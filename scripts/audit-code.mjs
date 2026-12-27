// Report candidates only. Runtime paths, plugins and entry points require human review.
import ts from 'typescript'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'

const files = execFileSync('git',['ls-files','-co','--exclude-standard','-z','src','tests','scripts','*.config.ts'],{encoding:'utf8',maxBuffer:8e6})
  .split('\0').filter(file=>file && existsSync(file)).filter(f=>/\.[cm]?[jt]sx?$/.test(f) && !f.startsWith('src/generated/'))
const manifest = JSON.parse(readFileSync('package.json','utf8'))
// The generated Prisma client imports the runtime. CLI tools run outside the graph.
const packages = new Set(['@prisma/client']), graph = new Map(), components = new Map()
const known = new Set(files)
for (const file of files) {
  const edges = []
  graph.set(file, edges)
  const source = ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
  function record(spec) {
    if (!spec.startsWith('.')) {
      packages.add(spec.split('/').slice(0,spec.startsWith('@')?2:1).join('/'))
      return
    }
    const base = normalize(join(dirname(file),spec)).replace(/\.js$/,'')
    const target = ['', '.ts','.tsx','.js','.mjs','/index.ts','/index.tsx'].map(ext=>base+ext).find(path=>known.has(path))
    if (target) edges.push(target)
  }
  function visit(node) {
    if ((ts.isImportDeclaration(node)||ts.isExportDeclaration(node)) && node.moduleSpecifier) record(node.moduleSpecifier.text)
    if (ts.isCallExpression(node) && (node.expression.kind===ts.SyntaxKind.ImportKeyword || node.expression.text==='require'||(ts.isCallExpression(node.expression) && node.expression.expression.text==='createRequire')) && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) record(node.arguments[0].text)
    if (ts.isNewExpression(node) && node.expression.text==='URL' && node.arguments?.[0] && ts.isStringLiteralLike(node.arguments[0])) record(node.arguments[0].text)
    if (file.startsWith('src/') && file.endsWith('.tsx') && (ts.isFunctionDeclaration(node)||ts.isVariableDeclaration(node)) && /^[A-Z]/.test(node.name?.getText() ?? '')) {
      const body = node.body ?? node.initializer?.body
      if (body && body.getWidth()>100 && /<[a-zA-Z>]/.test(body.getText())) {
        const key = ts.createPrinter({removeComments:true}).printNode(ts.EmitHint.Unspecified,body,source)
        if (!components.has(key)) components.set(key,[])
        components.get(key).push(file+'#'+node.name.getText())
      }
    }
    ts.forEachChild(node,visit)
  }
  visit(source)
}
const reached = new Set()
function follow(file) {
  if (reached.has(file)) return
  reached.add(file)
  for(const entry of graph.get(file) ?? []) follow(entry)
}
for(const file of [...files.filter(f=>!f.startsWith('src/')), 'src/main.tsx','src/mobile/main.tsx','src/server/index.ts','src/server/worker.ts','src/server/file-processing/server.ts']) follow(file)
const scripts = Object.values(manifest.scripts).join(' ').split(/\s+/)
console.log(JSON.stringify({
  files:files.length,
  unreachable:files.filter(f=>!reached.has(f)&&!f.endsWith('.d.ts')),
  identicalComponents:[...components.values()].filter(group=>group.length>1),
  unreferencedPackages:Object.keys({...manifest.dependencies,...manifest.devDependencies}).filter(name=>
    !packages.has(name) && !scripts.includes(name) && !name.startsWith('@types/') && !['tsx','sass-embedded','@capacitor/android'].includes(name))
},null,2))
