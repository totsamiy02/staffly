import interLicense from '../../assets/fonts/inter/OFL.txt?url'
import LegalDocument from './components/legal-document.tsx'
import { legalLinks } from './legal-data.ts'

export default function LicensesPage() {
  return <LegalDocument title="Лицензии материалов" description="Шрифты и изображения, которые используются в Staffly." sidebar={<nav className="legal-card" aria-label="Документы Staffly"><h2>Документы Staffly</h2><ul>{legalLinks.map(link => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}</ul></nav>} sections={[
    { id: 'inter', title: 'Inter', content: <>
      <p>Шрифт интерфейса и документов.</p>
      <dl><div><dt>Правообладатель</dt><dd>The Inter Project Authors</dd></div><div><dt>Лицензия</dt><dd>SIL Open Font License 1.1</dd></div></dl>
      <p><a href={interLicense} target="_blank" rel="noopener">Открыть текст лицензии</a></p>
    </> },
    { id: 'illustrations', title: 'Иллюстрации и знаки', content: <p>В справочнике используются изображения интерфейса Staffly. Знак Яндекс ID обозначает соответствующий способ входа.</p> },
  ]} />
}
