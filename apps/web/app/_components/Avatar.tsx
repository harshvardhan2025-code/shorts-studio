export function Avatar({ src, name, size = '', square = false }: { src?: string; name: string; size?: 'lg' | ''; square?: boolean }) {
  return <div className={'avatar ' + size + (square ? ' sq' : '')} style={src ? { backgroundImage: `url(${src})` } : undefined}>{src ? '' : (name[0] ?? '?').toUpperCase()}</div>
}
