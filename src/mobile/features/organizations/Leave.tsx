import { useAction } from '../../hooks/useAction'
import { perform } from '../../../platform/android'
import { Load } from '../../components/Load'

type Props = { done: () => void }
export function Leave({ id, done }: Props & { id: string }) {
  const { busy, run, error } = useAction()
  return (
    <Load get={() => perform('leaveInfo', { id })}>
      {(v) =>
        v.owner ? (
          'Сначала передайте владение организацией.'
        ) : (
          <>
            <p>
              Точки — {v.locationCount}, смены — {v.shifts}, задачи — {v.tasks}, согласования — {v.reviews}.
              Вы потеряете доступ к организации.
            </p>
            {error}
            <button
              className="option danger"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await perform('leave', { id, body: { employmentPeriodId: v.employmentPeriodId } })
                  done()
                })
              }
            >
              Подтвердить выход
            </button>
          </>
        )
      }
    </Load>
  )
}
