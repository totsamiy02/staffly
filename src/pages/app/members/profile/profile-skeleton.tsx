import './member-profile.scss'

export default function ProfileSkeleton() {
  return <div className="profile-placeholder" role="status" aria-label="Загружаем профиль…">
    <div className="profile-placeholder__identity">
      <span className="staffly-skeleton-shape" />
      <div><span className="staffly-skeleton-shape" /><span className="staffly-skeleton-shape" /></div>
    </div>
    <div className="staffly-skeleton-shape profile-placeholder__tabs" />
    <div className="profile-placeholder__facts">
      <span className="staffly-skeleton-shape" /><span className="staffly-skeleton-shape" />
    </div>
    <span className="staffly-skeleton-shape" />
    <span className="staffly-skeleton-shape" />
  </div>
}
