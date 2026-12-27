import { useLayoutEffect, useRef, useState, type ImgHTMLAttributes } from 'react'

type ImageProps = ImgHTMLAttributes<HTMLImageElement> & {
  src: string
  previewSrc?: string
}

function Image({ src, previewSrc, className = '', onLoad, onError, ...props }: ImageProps) {
  const ref = useRef<HTMLImageElement>(null)
  const [status, setStatus] = useState<'pending' | 'cached' | 'ready' | 'failed'>('pending')

  useLayoutEffect(() => {
    const image = ref.current
    if (image?.complete && image.naturalWidth) setStatus('cached')
  }, [])

  const image = <img
    {...props}
    ref={ref}
    src={src}
    className={`staffly-progressive-image ${className}`}
    data-image-state={status}
    onLoad={event => {
      setStatus(current => current === 'cached' ? current : 'ready')
      onLoad?.(event)
    }}
    onError={event => {
      setStatus('failed')
      onError?.(event)
    }}
  />

  if (!previewSrc) return image
  return <div className="staffly-progressive-preview" data-image-state={status}>
    {status === 'pending' && <div
      className="staffly-progressive-preview__blur"
      style={{ backgroundImage: `url("${previewSrc}")` }}
      aria-hidden="true"
    />}
    {image}
  </div>
}

export default function ProgressiveImage(props: ImageProps) {
  return <Image key={props.src} {...props} />
}
