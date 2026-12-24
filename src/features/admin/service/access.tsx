import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { permissionCatalog } from '../../../app/access/catalog.ts'
import Select from '../../../component/ui/select/select.tsx'
import RequestErrorMessage from '../../../component/ui/request-error-message.tsx'
import { useAdmin } from '../admin-data.tsx'
import { AdminBadge, AdminIcon, Empty, PageHead, Panel } from '../admin-elements.tsx'
import ConsoleLayout from '../console-layout.tsx'
import type { diagnoseAccess } from '../../../server/admin/service/access-diagnostic.ts'

type DiagnosticResult = Awaited<ReturnType<typeof diagnoseAccess>>
const fields = [
  { key: 'userId', label: 'Пользователь · ID', required: true },
  { key: 'organizationId', label: 'Организация · ID', required: true },
  { key: 'locationId', label: 'Точка · UUID, необязательно', required: false },
  { key: 'documentId', label: 'Документ · UUID, необязательно', required: false },
] as const

export default function AccessDiagnosticPage() {
  const [params] = useSearchParams()
  const userId = params.get('userId') ?? ''
  const organizationId = params.get('organizationId') ?? ''
  return <AccessDiagnostic key={JSON.stringify([userId, organizationId])} userId={userId} organizationId={organizationId} />
}

function AccessDiagnostic({ userId, organizationId }: { userId: string; organizationId: string }) {
  const { request } = useAdmin()
  const [values, setValues] = useState({ userId, organizationId, locationId: '', documentId: '', action: 'documents.view' })
  const [checked, setChecked] = useState<{ values: typeof values; result: DiagnosticResult } | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController>(null)
  useEffect(() => () => pending.current?.abort(), [])

  function change(key: keyof typeof values, value: string) {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
    setError(null)
    setChecked(null)
    setValues(current => ({ ...current, [key]: value }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setChecked(null)
    setError(null)
    const context = {
      userId: values.userId.trim(),
      organizationId: values.organizationId.trim(),
      locationId: values.locationId.trim(),
      documentId: values.documentId.trim(),
      action: values.action,
    }
    try {
      const result = await request<DiagnosticResult>('/service/access-diagnostic', {
        method: 'POST',
        signal: controller.signal,
        body: { ...context, locationId: context.locationId || undefined, documentId: context.documentId || undefined },
      })
      if (!controller.signal.aborted) setChecked({ values: context, result })
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure : new Error('Не удалось проверить доступ.'))
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  return <ConsoleLayout className="admin-console--access" section="Операции / Диагностика прав">
    <PageHead title="Диагностика прав" />
    <p className="admin-console-callout"><AdminIcon name="shield" /><span>Проверка показывает действующие права и не изменяет роли или доступ.</span></p>
    <div className="admin-console-access-grid">
      <Panel title="Проверить итоговый доступ">
        <form className="admin-access-diagnostic" onSubmit={submit}>
          {fields.map(({ key, label, required }) => <label className="admin-management-field" key={key}>
            <span>{label}</span>
            <input name={key} value={values[key]} required={required} onChange={event => change(key, event.target.value)} maxLength={36} />
          </label>)}
          <label className="admin-management-field"><span>Действие</span>
            <Select name="action" aria-label="Проверяемое действие" value={values.action} onChange={event => change('action', event.target.value)}>
              {permissionCatalog.map(permission => <option value={permission.key} key={permission.key}>{permission.group}: {permission.label}</option>)}
            </Select>
          </label>
          <button className="admin-btn admin-btn--primary" disabled={busy}>{busy ? 'Проверяем…' : 'Проверить доступ'}</button>
        </form>
        {error && <p role="alert"><RequestErrorMessage error={error} /></p>}
      </Panel>
      <Panel title="Результат проверки" action={checked && <AdminBadge tone={checked.result.allowed ? 'green' : 'amber'}>
        {checked.result.allowed ? 'Действие разрешено' : 'Доступ ограничен'}
      </AdminBadge>}>
        {checked ? <>
          <dl className="admin-diagnostic-context" aria-label="Проверенные параметры">
            {fields.filter(({ key }) => checked.values[key]).map(({ key, label }) => <div key={key}><dt>{label}</dt><dd>{checked.values[key]}</dd></div>)}
            <div><dt>Действие</dt><dd>{permissionCatalog.find(permission => permission.key === checked.values.action)?.label}</dd></div>
          </dl>
          {checked.result.role && <p className="admin-note">Итоговая роль: {checked.result.role}</p>}
          <ol className="admin-diagnostic-steps">{checked.result.steps.map((step, index) => <li key={step.key + index}>
            <AdminBadge tone={step.allowed ? 'green' : 'amber'}>{step.allowed ? 'Пройдено' : 'Отказ'}</AdminBadge>
            <div><strong>{step.reason}</strong>{step.next && <p>{step.next}</p>}</div>
          </li>)}</ol>
        </> : <Empty><span role="status">{busy ? 'Проверяем действующие права…' : 'Укажите параметры и нажмите «Проверить доступ».'}</span></Empty>}
      </Panel>
    </div>
  </ConsoleLayout>
}
