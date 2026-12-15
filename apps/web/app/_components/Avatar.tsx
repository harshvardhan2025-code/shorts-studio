export function Avatar({ src, name, size = '' }: { src?: string; name: string; size?: 'lg' | '' }) {
  return <div className={'avatar ' + size} style={src ? { backgroundImage: `url(${src})` } : undefined}>{src ? '' : (name[0] ?? '?').toUpperCase()}</div>
}
