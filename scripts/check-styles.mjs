import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { initAsyncCompiler } from 'sass-embedded'
import { chromium } from '@playwright/test'
import { parse, walk, generate } from 'css-tree'

const files = execFileSync('git',['ls-files','-co','--exclude-standard','-z','src','public'],{encoding:'utf8'}).split('\0').filter(file=>file && existsSync(file))
const declarations = []
const definitions = new Set(), uses = [], errors = new Set()
const compiler = await initAsyncCompiler()
let count = 0
try {
  for (const file of files) {
    if (/\.[jt]sx?$/.test(file)) {
      for (const match of readFileSync(file,'utf8').matchAll(/(?:setProperty\(\s*['"]|['"])(--[\w-]+)['"]\s*(?:as [\w.]+\])?[:,]/g)) definitions.add(match[1])
    }
    if (!/\.(scss|css)$/.test(file)) continue
    count++
    const {css} = await compiler.compileAsync(file,{logger:{warn(){}}})
    const ast = parse(css,{positions:true,onParseError:e=>errors.add(file+' '+e.message)})
    walk(ast,{visit:'Declaration',enter(node){
      const prop = node.property
      const value = generate(node.value)
      const location = file+' (compiled '+node.loc.start.line+')'
      for (const match of value.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)) uses.push([match[1],location])
      if (prop.startsWith('--')) { definitions.add(prop); return }
      if (this.atrule?.name !== 'font-face') declarations.push([prop,value,location])
    }})
  }
} finally { await compiler.dispose() }
// Test values with the target engine, including newer CSS math and gradient syntax.
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined)})
try {
  const page = await browser.newPage()
  const invalid = await page.evaluate(items => items.filter(([prop,value]) =>
    !/^-(moz|ms|o)-/.test(prop) && prop !== '-webkit-backdrop-filter' && !CSS.supports(prop,value)), declarations)
  for (const [prop,value,location] of invalid) errors.add(location+' '+prop+': '+value)
} finally { await browser.close() }
for (const [name,location] of uses) if (!definitions.has(name)) errors.add(location+' missing '+name)
console.log({files:count,variables:definitions.size,errors:errors.size})
for (const error of errors) console.error(error)
if (!count || errors.size) process.exitCode = 1
