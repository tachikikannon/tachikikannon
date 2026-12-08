'use client'
import { useState, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import Image from '@/components/SafeImage'
import { Link } from '@/i18n/navigation'
import { createClient } from '@/lib/supabase'
import { APPLICATION_CATEGORIES, MEDIA_CATEGORIES, INTERVIEW_FORMATS, TIME_SLOTS, type Media } from '@/types'
import { submitForm } from '@/lib/submitForm'
import { getSeason } from '@/lib/reservationSlots'
import { formatClock, monthLabel } from '@/lib/visitingHours'
import { PhoneHours } from '@/components/VisitingHours'
import { useVisitingHours } from '@/components/VisitingHoursProvider'

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024

const EMPTY_FORM = {
  category: '', name: '', contact_kana: '', company_name: '',
  postal_code: '', address: '', address_detail: '',
  email: '', email_confirm: '', phone: '', mobile: '', fax: '',
  photo_ref: '', attachment_url: '', attachment_filename: '',
  media_categories: [] as string[], media_name: '', media_content: '', publish_date: '',
  interview_formats: [] as string[],
  preferred_date_1: '', preferred_time_1: '',
  preferred_date_2: '', preferred_time_2: '',
  preferred_date_3: '', preferred_time_3: '',
  attendee_count: '', duration_minutes: '', request_notes: '',
  visit_date: '', group_name: '', course_number: '',
  adult_count: '', child_count: '', student_count: '', school_or_company: '',
  message: '',
}

function toggleValue(arr: string[], value: string) {
  return arr.includes(value) ? arr.filter(v => v !== value) : [...arr, value]
}

export default function ApplyForm() {
  const supabase = createClient()
  const searchParams = useSearchParams()
  const t = useTranslations('apply')
  const tc = useTranslations('common')
  const initialCategory = searchParams.get('category') ?? ''
  const initialPhoto = searchParams.get('photo') ?? ''

  const CATEGORY_LABELS: Record<string, string> = {
    '写真使用・貸出し許可申請': t('categoryPhoto'),
    'テレビ・雑誌撮影申請': t('categoryPress'),
    '団体予約申請': t('categoryGroupReservation'),
    '減免申請': t('categoryFeeReduction'),
    '諸堂使用申請': t('categoryVenueRental'),
    'その他': t('categoryOther'),
  }
  const MEDIA_CATEGORY_LABELS: Record<string, string> = {
    '一般書籍・雑誌': t('mediaCatBook'), 'テレビ': t('mediaCatTv'), 'ラジオ': t('mediaCatRadio'),
    'WEBメディア': t('mediaCatWeb'), '新聞': t('mediaCatNewspaper'), '映画': t('mediaCatMovie'),
    'DVD': t('mediaCatDvd'), 'フリーペーパー': t('mediaCatFreepaper'), 'パンフレット': t('mediaCatPamphlet'),
    '広報誌': t('mediaCatPr'), '教科書・教材': t('mediaCatTextbook'), '官公庁': t('mediaCatGov'),
    'その他': t('mediaCatOther'),
  }
  const INTERVIEW_FORMAT_LABELS: Record<string, string> = {
    '撮影': t('interviewFmtShoot'), '手持ち写真を使用': t('interviewFmtOwnPhoto'),
    '原稿確認': t('interviewFmtManuscript'), 'インタビュー': t('interviewFmtInterview'),
    '電話取材': t('interviewFmtPhone'), '写真貸し出し': t('interviewFmtPhotoLend'),
    '動画貸し出し': t('interviewFmtVideoLend'),
  }

  const [form, setForm] = useState({
    ...EMPTY_FORM,
    category: APPLICATION_CATEGORIES.includes(initialCategory as never) ? initialCategory : '',
    photo_ref: initialPhoto,
  })
  const [step, setStep] = useState<'input' | 'confirm' | 'done'>('input')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [submitError, setSubmitError] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [attachmentError, setAttachmentError] = useState('')
  const [photoMedia, setPhotoMedia] = useState<Media[]>([])
  const [personalShoot, setPersonalShoot] = useState(false)

  // メディア情報（撮影内容・取材形式を除く・希望日時等）は「テレビ・雑誌撮影申請」の内容。
  // ただし料金表（使用料の黄色い枠）だけは「諸堂使用申請」側に表示する
  const isTvMagazine = form.category === 'テレビ・雑誌撮影申請'
  const isVenueRental = form.category === '諸堂使用申請'
  const isGroupReservation = form.category === '団体予約申請'
  const isFeeReduction = form.category === '減免申請'
  // 諸堂使用申請で「個人撮影（メディア以外）」にチェックした場合はメディア情報を省略し、
  // 使用目的を「申請内容の詳細」に書いてもらう。DB列は増やさず media_categories に「個人撮影」を入れて記録する
  const isPersonalShoot = isVenueRental && personalShoot
  // 使用料の表の参拝時間は、第1希望日が入力されていればその月、未入力なら今の月の時間で表示する
  const lang = useLocale() === 'en' ? 'en' : 'ja'
  const { month: currentMonth, seasonHours } = useVisitingHours()
  const feeMonth = Number(form.preferred_date_1.split('-')[1]) || currentMonth
  const feeHours = seasonHours[getSeason(feeMonth)]
  const feeOpen = formatClock(feeHours.open, lang)
  const feeClose = formatClock(feeHours.close, lang)
  const needsMediaInfo = isTvMagazine || (isVenueRental && !isPersonalShoot)

  useEffect(() => {
    const ids = form.photo_ref.split(',').map(s => s.trim()).filter(Boolean)
    if (ids.length === 0) { setPhotoMedia([]); return }
    supabase.from('media').select('*').in('id', ids).then(({ data }) => setPhotoMedia((data ?? []) as Media[]))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.photo_ref])

  useEffect(() => {
    if (APPLICATION_CATEGORIES.includes(initialCategory as never)) {
      setForm(f => ({ ...f, category: initialCategory, photo_ref: initialPhoto }))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCategory, initialPhoto])

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm(f => ({ ...f, [key]: value }))
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.type !== 'application/pdf') { setAttachmentError(t('attachmentErrorType')); return }
    if (file.size > MAX_ATTACHMENT_BYTES) { setAttachmentError(t('attachmentErrorSize')); return }
    setAttachmentError('')
    setUploading(true)
    const ext = file.name.split('.').pop() || 'pdf'
    const path = `${crypto.randomUUID()}.${ext}`
    const { error } = await supabase.storage.from('application-attachments').upload(path, file, { contentType: file.type })
    if (error) { setAttachmentError(`${t('attachmentErrorUpload')}${error.message ? ` (${error.message})` : ''}`); setUploading(false); return }
    // バケットは非公開のため公開URLは保存せず、パスだけを保存する（管理画面が期限付きリンクで開く）
    setForm(f => ({ ...f, attachment_url: path, attachment_filename: file.name }))
    setUploading(false)
  }

  function removeAttachment() {
    setForm(f => ({ ...f, attachment_url: '', attachment_filename: '' }))
  }

  function goToConfirm(e: React.FormEvent) {
    e.preventDefault()
    if (form.email !== form.email_confirm) { setFormError(t('emailMismatchError')); return }
    if (needsMediaInfo && form.media_categories.length === 0) { setFormError(t('mediaCategoryRequired')); return }
    if (isPersonalShoot && !form.message.trim()) { setFormError(t('personalPurposeRequired')); return }
    if (isTvMagazine && form.interview_formats.length === 0) { setFormError(t('interviewFormatRequired')); return }
    setFormError('')
    setStep('confirm')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function backToInput() {
    setStep('input')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleSubmit() {
    setSubmitting(true)
    setSubmitError(false)
    const { email_confirm, ...formPayload } = form
    void email_confirm
    const payload = isPersonalShoot
      ? { ...formPayload, media_categories: ['個人撮影'], media_name: '', media_content: '', publish_date: '' }
      : formPayload
    const ok = await submitForm('application', payload)
    if (!ok) { setSubmitError(true); setSubmitting(false); return }
    setSubmitting(false)
    setStep('done')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const confirmRows: [string, string][] = [
    [t('categoryLabel'), CATEGORY_LABELS[form.category] ?? form.category],
    ...(form.photo_ref ? [[t('photoRefLabel'), `${photoMedia.length || form.photo_ref.split(',').filter(Boolean).length}${t('photoCountUnit')}`] as [string, string]] : []),
    [t('nameLabel'), form.name],
    ...(form.contact_kana ? [[t('contactKanaLabel'), form.contact_kana] as [string, string]] : []),
    ...(form.company_name ? [[t('companyNameLabel'), form.company_name] as [string, string]] : []),
    ...(form.postal_code ? [[t('postalCodeLabel'), form.postal_code] as [string, string]] : []),
    ...(form.address || form.address_detail ? [[t('addressLabel'), [form.address, form.address_detail].filter(Boolean).join(' ')] as [string, string]] : []),
    [t('emailLabel'), form.email],
    ...(form.phone ? [[t('phoneLabel'), form.phone] as [string, string]] : []),
    ...(form.mobile ? [[t('mobileLabel'), form.mobile] as [string, string]] : []),
    ...(form.fax ? [[t('faxLabel'), form.fax] as [string, string]] : []),
    ...(form.attachment_filename ? [[t('attachmentLabel'), form.attachment_filename] as [string, string]] : []),
  ]
  const preferredDateLabel = (n: 1 | 2 | 3) => t((isVenueRental ? `venuePreferredDateLabel${n}` : `preferredDateLabel${n}`) as 'preferredDateLabel1')
  const mediaRows: [string, string][] = (isTvMagazine || isVenueRental) ? [
    ...(isPersonalShoot ? [[t('usageTypeLabel'), t('personalShootOption')] as [string, string]] : [
      [t('mediaCategoryLabel'), form.media_categories.map(c => MEDIA_CATEGORY_LABELS[c] ?? c).join('、')] as [string, string],
      [t('mediaNameLabel'), form.media_name] as [string, string],
      [t('mediaContentLabel'), form.media_content] as [string, string],
      ...(form.publish_date ? [[t('publishDateLabel'), form.publish_date] as [string, string]] : []),
    ]),
    ...(isTvMagazine ? [[t('interviewFormatLabel'), form.interview_formats.map(f => INTERVIEW_FORMAT_LABELS[f] ?? f).join('、')] as [string, string]] : []),
    [preferredDateLabel(1), `${form.preferred_date_1} ${form.preferred_time_1}`],
    ...(form.preferred_date_2 ? [[preferredDateLabel(2), `${form.preferred_date_2} ${form.preferred_time_2}`] as [string, string]] : []),
    ...(form.preferred_date_3 ? [[preferredDateLabel(3), `${form.preferred_date_3} ${form.preferred_time_3}`] as [string, string]] : []),
    ...(form.attendee_count ? [[t('attendeeCountLabel'), `${form.attendee_count}${t('attendeeCountSuffix')}`] as [string, string]] : []),
    ...(form.duration_minutes ? [[t('durationLabel'), `${form.duration_minutes}${t('durationSuffix')}`] as [string, string]] : []),
    ...(form.request_notes ? [[t('requestNotesLabel'), form.request_notes] as [string, string]] : []),
  ] : []
  const groupFeeRows: [string, string][] = (isGroupReservation || isFeeReduction) ? [
    [t('visitDateLabel'), form.visit_date],
    ...(isFeeReduction && form.school_or_company ? [[t('schoolOrCompanyLabel'), form.school_or_company] as [string, string]] : []),
    [t('groupNameLabel'), form.group_name],
    ...(isGroupReservation && form.course_number ? [[t('courseNumberLabel'), form.course_number] as [string, string]] : []),
    [t('adultCountLabel'), `${form.adult_count}${t('attendeeCountSuffix')}`],
    ...(isGroupReservation && form.child_count ? [[t('childCountLabel'), `${form.child_count}${t('attendeeCountSuffix')}`] as [string, string]] : []),
    ...(isFeeReduction && form.student_count ? [[t('studentCountLabel'), `${form.student_count}${t('attendeeCountSuffix')}`] as [string, string]] : []),
  ] : []
  const messageLabel = (isGroupReservation || isFeeReduction) ? t('summaryLabel') : isPersonalShoot ? t('personalShootMessageLabel') : t('messageLabel')
  const allRows: [string, string][] = [...confirmRows, ...mediaRows, ...groupFeeRows, ...(form.message ? [[messageLabel, form.message] as [string, string]] : [])]

  if (step === 'done') return (
    <main className="min-h-screen pt-24 pb-16 px-4">
      <div className="max-w-lg mx-auto">
        <div className="text-center mb-8">
          <p className="text-5xl mb-4">📝</p>
          <h1 className="text-2xl font-serif text-navy mb-3">{t('doneTitle')}</h1>
          <p className="text-gray-600 text-sm leading-relaxed">{t('doneText')}</p>
        </div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-serif text-navy text-base">{t('doneSummaryHeading')}</h2>
          <button type="button" onClick={() => window.print()}
            className="print:hidden text-xs px-4 py-2 border border-navy text-navy rounded-full hover:bg-navy hover:text-white transition-colors">
            🖨 {t('printButton')}
          </button>
        </div>
        <dl className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100 text-sm">
          {allRows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[8rem_1fr] gap-3 px-4 py-3">
              <dt className="text-gray-500">{label}</dt>
              <dd className="whitespace-pre-wrap break-words min-w-0">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </main>
  )

  return (
    <main className="pt-24 pb-16 px-4">
      <div className="max-w-lg mx-auto">
        <nav className="text-xs text-gray-400 mb-6"><Link href="/">{tc('breadcrumbHome')}</Link> &gt; {t('title')}</nav>
        <h1 className="text-3xl font-serif text-navy mb-1">{t('title')}</h1>
        <p className="text-gray-500 text-sm mb-8">{t('intro')}</p>

        <div className="mb-8 p-5 bg-cream-alt rounded-xl flex flex-col sm:flex-row items-center gap-4">
          <div className="flex-1">
            <p className="font-serif text-navy text-sm mb-1">{t('photoBannerTitle')}</p>
            <p className="text-xs text-gray-600 leading-relaxed">{t('photoBannerText')}</p>
          </div>
          <Link href="/photos" className="flex-shrink-0 px-5 py-2.5 bg-navy text-white text-xs rounded-full hover:bg-navy/80 transition-colors whitespace-nowrap">
            {t('photoBannerCta')}
          </Link>
        </div>

        {step === 'input' && (
          <form onSubmit={goToConfirm} className="space-y-5">
            <div>
              <label className="admin-label">{t('categoryLabel')}</label>
              <select required className="admin-input" value={form.category}
                onChange={e => update('category', e.target.value)}>
                <option value="" disabled>{t('categoryPlaceholder')}</option>
                {APPLICATION_CATEGORIES.map(c => <option key={c} value={c}>{CATEGORY_LABELS[c] ?? c}</option>)}
              </select>
            </div>
            {form.photo_ref && (
              <div>
                <label className="admin-label">{t('photoRefLabel')}</label>
                {photoMedia.length > 0 ? (
                  <div className="grid grid-cols-4 gap-2">
                    {photoMedia.map(m => (
                      <div key={m.id} className="relative h-16 rounded-lg overflow-hidden border border-gray-200">
                        <Image src={m.public_url} alt="" fill className="object-cover" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400">{t('photoRefLoading')}</p>
                )}
              </div>
            )}
            <div>
              <label className="admin-label">{t('nameLabel')}</label>
              <input required className="admin-input" value={form.name} onChange={e => update('name', e.target.value)} />
            </div>
            <div>
              <label className="admin-label">{t('contactKanaLabel')}</label>
              <input className="admin-input" value={form.contact_kana} onChange={e => update('contact_kana', e.target.value)} />
            </div>
            <div>
              <label className="admin-label">{t('companyNameLabel')}</label>
              <input className="admin-input" value={form.company_name} onChange={e => update('company_name', e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="admin-label">{t('postalCodeLabel')}</label>
                <input className="admin-input" value={form.postal_code} onChange={e => update('postal_code', e.target.value)} />
              </div>
              <div>
                <label className="admin-label">{t('addressLabel')}</label>
                <input className="admin-input" value={form.address} onChange={e => update('address', e.target.value)} />
              </div>
            </div>
            <div>
              <label className="admin-label">{t('addressDetailLabel')}</label>
              <input className="admin-input" value={form.address_detail} onChange={e => update('address_detail', e.target.value)} />
            </div>
            <div>
              <label className="admin-label">{t('emailLabel')}</label>
              <input type="email" required className="admin-input" value={form.email} onChange={e => update('email', e.target.value)} />
            </div>
            <div>
              <label className="admin-label">{t('emailConfirmLabel')}</label>
              <input type="email" required className="admin-input" value={form.email_confirm} onChange={e => update('email_confirm', e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="admin-label">{t('phoneLabel')}</label>
                <input className="admin-input" value={form.phone} onChange={e => update('phone', e.target.value)} />
              </div>
              <div>
                <label className="admin-label">{t('mobileLabel')}</label>
                <input className="admin-input" value={form.mobile} onChange={e => update('mobile', e.target.value)} />
              </div>
            </div>
            <div>
              <label className="admin-label">{t('faxLabel')}</label>
              <input className="admin-input" value={form.fax} onChange={e => update('fax', e.target.value)} />
            </div>

            {(isGroupReservation || isFeeReduction) && (
              <div className="space-y-5 border-t border-gray-200 pt-6">
                <h2 className="font-serif text-navy text-lg">
                  {isGroupReservation ? t('sectionGroupReservationHeading') : t('sectionFeeReductionHeading')}
                </h2>
                <div>
                  <label className="admin-label">{t('visitDateLabel')}</label>
                  <input type="date" required className="admin-input" value={form.visit_date} onChange={e => update('visit_date', e.target.value)} />
                  {isGroupReservation && <p className="text-xs text-gray-400 mt-1">{t('visitDateNote')}</p>}
                </div>
                {isFeeReduction && (
                  <div>
                    <label className="admin-label">{t('schoolOrCompanyLabel')}</label>
                    <input required className="admin-input" value={form.school_or_company} onChange={e => update('school_or_company', e.target.value)} />
                  </div>
                )}
                <div>
                  <label className="admin-label">{t('groupNameLabel')}</label>
                  <input required className="admin-input" value={form.group_name} onChange={e => update('group_name', e.target.value)} />
                </div>
                {isGroupReservation && (
                  <div>
                    <label className="admin-label">{t('courseNumberLabel')}</label>
                    <input className="admin-input" value={form.course_number} onChange={e => update('course_number', e.target.value)} />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="admin-label">{t('adultCountLabel')}</label>
                    <div className="flex items-center gap-2">
                      <input required inputMode="numeric" className="admin-input" value={form.adult_count} onChange={e => update('adult_count', e.target.value)} />
                      <span className="text-sm text-gray-500 whitespace-nowrap">{t('attendeeCountSuffix')}</span>
                    </div>
                  </div>
                  {isGroupReservation ? (
                    <div>
                      <label className="admin-label">{t('childCountLabel')}</label>
                      <div className="flex items-center gap-2">
                        <input inputMode="numeric" className="admin-input" value={form.child_count} onChange={e => update('child_count', e.target.value)} />
                        <span className="text-sm text-gray-500 whitespace-nowrap">{t('attendeeCountSuffix')}</span>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="admin-label">{t('studentCountLabel')}</label>
                      <div className="flex items-center gap-2">
                        <input inputMode="numeric" className="admin-input" value={form.student_count} onChange={e => update('student_count', e.target.value)} />
                        <span className="text-sm text-gray-500 whitespace-nowrap">{t('attendeeCountSuffix')}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {isVenueRental && (
              <div className="space-y-5 border-t border-gray-200 pt-6">
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-700 space-y-1">
                  <p className="font-medium text-amber-800 mb-1">{t('filmingFeeHeading', { month: monthLabel(feeMonth, lang) })}</p>
                  <p>{t('filmingFeeMorning', { open: feeOpen })}</p>
                  <p>{t('filmingFeeAfternoon', { close: feeClose })}</p>
                  <p>{t('filmingFeeFullDay', { open: feeOpen, close: feeClose })}</p>
                  <p>{t('filmingFeeOutside')}</p>
                  <p className="pt-1">{t('filmingFeeExclusiveNote')}</p>
                </div>
                <div>
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input type="checkbox" checked={personalShoot} onChange={e => setPersonalShoot(e.target.checked)} />
                    {t('personalShootOption')}
                  </label>
                  <p className="text-xs text-gray-500 mt-1 ml-6">{t('personalShootNote')}</p>
                </div>
              </div>
            )}

            {(isTvMagazine || isVenueRental) && (
              <div className="space-y-5 border-t border-gray-200 pt-6">
                {!isPersonalShoot && (<>
                <h2 className="font-serif text-navy text-lg">{t('sectionMediaHeading')}</h2>
                <div>
                  <label className="admin-label">{t('mediaCategoryLabel')}</label>
                  <div className="grid grid-cols-2 gap-2">
                    {MEDIA_CATEGORIES.map(c => (
                      <label key={c} className="flex items-center gap-2 text-sm text-gray-700">
                        <input type="checkbox" checked={form.media_categories.includes(c)}
                          onChange={() => update('media_categories', toggleValue(form.media_categories, c))} />
                        {MEDIA_CATEGORY_LABELS[c]}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="admin-label">{t('mediaNameLabel')}</label>
                  <input required className="admin-input" value={form.media_name} onChange={e => update('media_name', e.target.value)} />
                </div>
                <div>
                  <label className="admin-label">{t('mediaContentLabel')}</label>
                  <textarea required className="admin-input min-h-[100px]" value={form.media_content} onChange={e => update('media_content', e.target.value)} />
                </div>
                <div>
                  <label className="admin-label">{t('publishDateLabel')}</label>
                  <input className="admin-input" value={form.publish_date} onChange={e => update('publish_date', e.target.value)} />
                </div>
                </>)}

                {/* 取材形式（撮影・インタビュー等）は撮影取材固有の内容のため、
                    諸堂使用申請では表示しない */}
                {isTvMagazine && (
                  <>
                    <h2 className="font-serif text-navy text-lg pt-2">{t('sectionInterviewHeading')}</h2>
                    <div>
                      <label className="admin-label">{t('interviewFormatLabel')}</label>
                      <div className="grid grid-cols-2 gap-2">
                        {INTERVIEW_FORMATS.map(f => (
                          <label key={f} className="flex items-center gap-2 text-sm text-gray-700">
                            <input type="checkbox" checked={form.interview_formats.includes(f)}
                              onChange={() => update('interview_formats', toggleValue(form.interview_formats, f))} />
                            {INTERVIEW_FORMAT_LABELS[f]}
                          </label>
                        ))}
                      </div>
                    </div>
                  </>
                )}
                {([1, 2, 3] as const).map(n => (
                  <div key={n} className="grid grid-cols-[1fr_8rem] gap-2 items-end">
                    <div>
                      <label className="admin-label">
                        {t((isVenueRental ? `venuePreferredDateLabel${n}` : `preferredDateLabel${n}`) as 'preferredDateLabel1')}
                      </label>
                      <input type="date" required={n === 1} className="admin-input"
                        value={form[`preferred_date_${n}` as 'preferred_date_1']}
                        onChange={e => update(`preferred_date_${n}` as 'preferred_date_1', e.target.value)} />
                    </div>
                    <select required={n === 1} className="admin-input"
                      value={form[`preferred_time_${n}` as 'preferred_time_1']}
                      onChange={e => update(`preferred_time_${n}` as 'preferred_time_1', e.target.value)}>
                      <option value="" disabled>--:--</option>
                      {TIME_SLOTS.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                ))}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="admin-label">{t('attendeeCountLabel')}</label>
                    <div className="flex items-center gap-2">
                      <input className="admin-input" value={form.attendee_count} onChange={e => update('attendee_count', e.target.value)} />
                      <span className="text-sm text-gray-500 whitespace-nowrap">{t('attendeeCountSuffix')}</span>
                    </div>
                  </div>
                  <div>
                    <label className="admin-label">{t('durationLabel')}</label>
                    <div className="flex items-center gap-2">
                      <input className="admin-input" value={form.duration_minutes} onChange={e => update('duration_minutes', e.target.value)} />
                      <span className="text-sm text-gray-500 whitespace-nowrap">{t('durationSuffix')}</span>
                    </div>
                  </div>
                </div>
                <div>
                  <label className="admin-label">{t('requestNotesLabel')}</label>
                  <textarea className="admin-input min-h-[100px]" value={form.request_notes} onChange={e => update('request_notes', e.target.value)} />
                </div>
              </div>
            )}

            <div className="border-t border-gray-200 pt-6">
              <label className="admin-label">{isGroupReservation ? t('itineraryLabel') : t('attachmentLabel')}</label>
              {!isGroupReservation && <p className="text-xs text-gray-400 mb-2">{t('attachmentHint')}</p>}
              {form.attachment_filename ? (
                <div className="flex items-center gap-3 bg-cream-alt rounded-lg px-4 py-3 text-sm">
                  <span className="text-navy">✓ {form.attachment_filename}</span>
                  <button type="button" onClick={removeAttachment} className="text-red-500 text-xs hover:underline ml-auto">
                    {t('attachmentRemove')}
                  </button>
                </div>
              ) : (
                <input type="file" accept="application/pdf" onChange={handleFileChange} disabled={uploading}
                  className="admin-input" />
              )}
              {uploading && <p className="text-xs text-gray-500 mt-2">{t('attachmentUploading')}</p>}
              {attachmentError && <p className="text-xs text-red-600 mt-2">{attachmentError}</p>}
            </div>

            <div>
              <label className="admin-label">{messageLabel}</label>
              {isPersonalShoot && <p className="text-xs text-gray-500 mb-2">{t('personalShootNote')}</p>}
              <textarea required={isPersonalShoot} className="admin-input min-h-[150px]" placeholder={(isGroupReservation || isFeeReduction) ? '' : t('messagePlaceholder')}
                value={form.message} onChange={e => update('message', e.target.value)} />
            </div>
            {formError && <p className="text-red-600 text-sm">{formError}</p>}
            <button type="submit" disabled={uploading} className="btn-primary w-full text-center disabled:opacity-50">
              {t('goToConfirm')}
            </button>
          </form>
        )}

        {step === 'confirm' && (
          <div className="space-y-6">
            <h2 className="font-serif text-navy text-xl">{t('confirmHeading')}</h2>
            <p className="text-sm text-gray-500">{t('confirmNote')}</p>
            <dl className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100 text-sm">
              {allRows.map(([label, value]) => (
                <div key={label} className="grid grid-cols-[8rem_1fr] gap-3 px-4 py-3">
                  <dt className="text-gray-500">{label}</dt>
                  <dd className="whitespace-pre-wrap break-words min-w-0">{value}</dd>
                </div>
              ))}
            </dl>
            {submitError && <p className="text-red-600 text-sm">{t('submitError')}</p>}
            <div className="flex gap-3">
              <button type="button" onClick={backToInput} disabled={submitting}
                className="flex-1 border border-navy text-navy rounded-full py-3 text-sm hover:bg-navy/5 transition-colors disabled:opacity-50">
                {t('backButton')}
              </button>
              <button type="button" onClick={handleSubmit} disabled={submitting}
                className="flex-1 btn-primary text-center disabled:opacity-50">
                {submitting ? t('submitting') : t('confirmSubmit')}
              </button>
            </div>
          </div>
        )}

        <div className="mt-10 p-5 bg-cream-alt rounded-xl text-sm text-gray-600">
          <p className="font-medium text-navy mb-2">{t('phoneContactTitle')}</p>
          <p>TEL：0288-55-0013</p>
          <p className="text-xs text-gray-400 mt-1"><PhoneHours /></p>
        </div>
      </div>
    </main>
  )
}
