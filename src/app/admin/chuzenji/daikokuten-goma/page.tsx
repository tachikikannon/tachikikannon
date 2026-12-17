'use client'
import SectionEditor from '@/components/admin/SectionEditor'
import { DGOMA_FIELDS } from '@/lib/daikokuten-goma-content'

// 大黒天護摩祈願ページ（/prayer/daikokuten-goma）の文章を編集する。
export default function AdminChuzenjiDaikokutenGoma() {
  return <SectionEditor title="大黒天護摩" href="/prayer/daikokuten-goma" fields={DGOMA_FIELDS as never} />
}
