// お問い合わせ・行事の申込／申請／代金引換のフォーム送信（ブラウザ側）。
// 登録と通知（メール・LINE・自動返信）はサーバー（/api/forms/…）がまとめて行う。
// 送信に失敗して同じ内容のまま再送信したときは同じ番号を使い、サーバー側で二重登録を防ぐ。

export type FormKind = 'contact' | 'application' | 'cod-order'

const pendingIds = new Map<string, string>()

export async function submitForm(kind: FormKind, payload: Record<string, unknown>): Promise<boolean> {
  const key = kind + JSON.stringify(payload)
  const id = pendingIds.get(key) ?? crypto.randomUUID()
  pendingIds.set(key, id)
  try {
    const res = await fetch(`/api/forms/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, id }),
    })
    const data = await res.json().catch(() => null)
    if (res.ok && data?.ok) {
      pendingIds.delete(key)
      return true
    }
  } catch {
    // 通信エラー（電波が切れた等）は失敗として扱い、フォームにエラーを表示する
  }
  return false
}
