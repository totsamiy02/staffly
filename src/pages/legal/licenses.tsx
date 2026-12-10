import interLicense from '../../assets/fonts/inter/OFL.txt?url'
import { version as pdfVersion } from 'pdfjs-dist/package.json'
import LegalDocument from './components/legal-document.tsx'
import { legalLinks } from './legal-data.ts'

const pdfAssets = `/pdfjs/${pdfVersion}`

export default function LicensesPage() {
  return <LegalDocument title="Лицензии материалов" description="Шрифты и изображения, которые используются в Staffly." sidebar={<nav className="legal-card" aria-label="Документы Staffly"><h2>Документы Staffly</h2><ul>{legalLinks.map(link => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}</ul></nav>} sections={[
    { id: 'inter', title: 'Inter', content: <>
      <p>Шрифт интерфейса и документов.</p>
      <dl><div><dt>Правообладатель</dt><dd>The Inter Project Authors</dd></div><div><dt>Лицензия</dt><dd>SIL Open Font License 1.1</dd></div></dl>
      <p><a href={interLicense} target="_blank" rel="noopener">Открыть текст лицензии</a></p>
    </> },
    { id: 'pdf', title: 'PDF.js и шрифты для просмотра PDF', content: <>
      <p>Встроенный просмотрщик PDF использует PDF.js и поставляемые с ним шрифты и таблицы символов.</p>
      <ul>
        <li><a href={`${pdfAssets}/LICENSE`}>PDF.js · Apache License 2.0</a></li>
        <li><a href={`${pdfAssets}/standard_fonts/LICENSE_FOXIT`}>Шрифты Foxit</a></li>
        <li><a href={`${pdfAssets}/standard_fonts/LICENSE_LIBERATION`}>Шрифты Liberation</a></li>
        <li><a href={`${pdfAssets}/cmaps/LICENSE`}>Таблицы символов CMap</a></li>
      </ul>
    </> },
    { id: 'illustrations', title: 'Иллюстрации и знаки', content: <p>В справочнике используются изображения интерфейса Staffly. Знак Яндекс ID обозначает соответствующий способ входа. <a href="https://yandex.ru/dev/id/doc/ru/codes/buttons-design">Правила оформления кнопки Яндекс ID</a>.</p> },
  ]} />
}
