import type { ComponentProps } from 'react'
import { Link } from 'react-router-dom'

type Rest = Omit<ComponentProps<typeof Link>, 'to' | 'target'>

/** 指向个股页的链接：在新标签页打开，方便同时看几只股票和传媒频道，在标签页之间切换 */
export default function StockLink({ code, ...rest }: { code: string } & Rest) {
  return <Link to={`/s/${code}`} target="_blank" rel="noopener" {...rest} />
}

/** 指向「我的自选」的链接：也在新标签页打开；已经开着自选页时，回到那个标签页，不重复开 */
export function WatchLink(rest: Rest) {
  return <Link to="/watch" target="qingyu-watch" {...rest} />
}

/** 指向「传媒频道」的链接：同样在新标签页打开，已经开着时回到那个标签页 */
export function MediaLink(rest: Rest) {
  return <Link to="/sector/media" target="qingyu-media" {...rest} />
}
