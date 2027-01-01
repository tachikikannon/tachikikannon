'use client'
import { Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import EntryForm from '@/components/admin/EntryForm'

function NewReservationPageContent() {
  const searchParams = useSearchParams()
  // 予約スケジュール画面で選んだ日付から遷移してきた場合、その日付を引き継ぐ
  const initialDateParam = searchParams.get('date') ?? ''

  return (
    <div className="p-4 sm:p-8 max-w-3xl">
      <div className="flex items-center justify-between mb-1 flex-wrap gap-3">
        <h1 className="text-2xl font-serif text-navy">新規予約登録</h1>
        <div className="flex items-center gap-4">
          <Link href="/admin/reservations/schedule" className="text-sm text-navy underline">予約スケジュールを見る →</Link>
          <Link href="/admin/reservations" className="text-sm text-navy underline">予約検索を見る →</Link>
        </div>
      </div>
      <p className="text-sm text-gray-500 mb-6">
        種類と日付を選ぶと、必要な項目が出ます。参拝・行事・会議などの予定も、ここから入力できます。
      </p>

      <div className="bg-white rounded-xl shadow p-5">
        <EntryForm initialDate={initialDateParam || undefined} />
      </div>
    </div>
  )
}

export default function AdminNewReservationPage() {
  return (
    <Suspense fallback={null}>
      <NewReservationPageContent />
    </Suspense>
  )
}
