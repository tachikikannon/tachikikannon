'use client'
import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import { normalizeStaleList } from '@/lib/site-content'
import ListEditor, { type ListField } from '@/components/admin/ListEditor'

// clearable: 空欄で保存したら公開ページで「非表示」になるフィールド（公開側も空文字を尊重する実装が必要）。
// 管理画面でも、空欄で保存済みなら既定文で埋め直さずに空欄のまま表示する。
type TextField = { key: string; label: string; hint?: string; multiline?: boolean; defaultValue?: string; type?: 'text'; translatable?: boolean; clearable?: boolean }
type ListFieldDef = { key: string; label: string; type: 'list'; listFields: ListField[]; defaultValue: string; translatable?: boolean; defaultValueEn?: string; requireItemKey?: string }
type BooleanField = { key: string; label: string; type: 'boolean'; defaultValue?: string; checkboxLabel?: string }
// 日付（カレンダーから選択、"YYYY-MM-DD" で保存）。clearLabel を付けると日付を消すボタンを出す
type DateField = { key: string; label: string; type: 'date'; defaultValue?: string; clearLabel?: string }
export type Field = TextField | ListFieldDef | BooleanField | DateField

interface Props {
  title: string
  href: string
  fields: Field[]
  accent?: 'navy' | 'onsenji'
}

export default function SectionEditor({ title, href, fields, accent = 'navy' }: Props) {
  const supabase = createClient()
  const [values, setValues] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  useEffect(() => {
    const defaults: Record<string, string> = {}
    fields.forEach(f => { if (f.defaultValue) defaults[f.key] = f.defaultValue })
    // 英語訳の既定値（defaultValueEn）がある文字の欄は、英語欄にも既定値を表示しておく
    fields.forEach(f => {
      const en = (f as { defaultValueEn?: string }).defaultValueEn
      if (f.type !== 'list' && en) defaults[`${f.key}_en`] = en
    })
    const clearableKeys = new Set(fields.filter(f => 'clearable' in f && f.clearable).map(f => f.key))
    supabase.from('site_content').select('key,value').then(({ data }) => {
      const map: Record<string, string> = { ...defaults }
      data?.forEach(row => { if (row.value || clearableKeys.has(row.key)) map[row.key] = row.value ?? '' })
      fields.forEach(f => {
        if (f.type === 'list' && f.requireItemKey) {
          map[f.key] = normalizeStaleList(map[f.key] ?? f.defaultValue, f.defaultValue, f.requireItemKey)
          if (f.translatable) {
            const fallbackEn = f.defaultValueEn ?? '[]'
            map[`${f.key}_en`] = normalizeStaleList(map[`${f.key}_en`] ?? fallbackEn, fallbackEn, f.requireItemKey)
          }
        }
      })
      setValues(map)
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function save(key: string) {
    setSaving(key)
    await supabase.from('site_content').upsert({ key, value: values[key] ?? '' }, { onConflict: 'key' })
    setSaving(null)
    setSaved(key)
    setTimeout(() => setSaved(null), 2000)
  }

  const dotColor = accent === 'onsenji' ? 'bg-onsenji' : 'bg-navy'

  return (
    <div className="p-8 max-w-2xl">
      <div className="flex items-center gap-3 mb-1">
        <span className={`inline-block w-3 h-3 rounded-full ${dotColor}`} />
        <h1 className="text-2xl font-serif text-gray-800">{title}</h1>
      </div>
      <a href={href} target="_blank" rel="noopener" className="text-xs text-blue-500 hover:underline ml-4 block mb-6">
        {href} ↗
      </a>
      <p className="text-gray-500 text-sm mb-8">変更後は「保存」を押してください。すぐにサイトに反映されます。</p>

      <div className="bg-white rounded-xl shadow-sm p-6 space-y-6">
        {fields.map((field) => (
          <div key={field.key}>
            <label className="admin-label">{field.label}</label>
            {'hint' in field && field.hint && <p className="text-xs text-gray-400 mb-2">{field.hint}</p>}
            {field.type === 'boolean' ? (
              <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4"
                  checked={(values[field.key] ?? field.defaultValue ?? 'false') === 'true'}
                  onChange={e => setValues(v => ({ ...v, [field.key]: e.target.checked ? 'true' : 'false' }))}
                />
                {field.checkboxLabel ?? '有効にする'}
              </label>
            ) : field.type === 'date' ? (
              <div className="flex items-center gap-3">
                <input
                  type="date"
                  className="admin-input max-w-[12rem]"
                  value={values[field.key] ?? ''}
                  onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))}
                />
                {field.clearLabel && (
                  <button
                    type="button"
                    onClick={() => setValues(v => ({ ...v, [field.key]: '' }))}
                    className="text-xs text-gray-500 underline hover:text-gray-700 whitespace-nowrap"
                  >
                    {field.clearLabel}
                  </button>
                )}
              </div>
            ) : field.type === 'list' ? (
              <ListEditor
                value={values[field.key] ?? field.defaultValue}
                fields={field.listFields}
                onChange={val => setValues(v => ({ ...v, [field.key]: val }))}
              />
            ) : field.multiline ? (
              <textarea
                className="admin-input min-h-[100px]"
                value={values[field.key] ?? ''}
                placeholder={field.defaultValue}
                onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))}
              />
            ) : (
              <input
                type="text"
                className="admin-input"
                value={values[field.key] ?? ''}
                placeholder={field.defaultValue}
                onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))}
              />
            )}
            <div className="mt-2 flex justify-end">
              <button
                onClick={() => save(field.key)}
                disabled={saving === field.key}
                className="btn-primary text-sm px-5 py-2 disabled:opacity-50"
              >
                {saving === field.key ? '保存中...' : saved === field.key ? '✓ 保存しました' : '保存'}
              </button>
            </div>
            {field.type === 'list' && field.translatable && (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <label className="admin-label text-gray-400">英語訳（未入力の場合は日本語が表示されます）</label>
                <ListEditor
                  value={values[`${field.key}_en`] ?? field.defaultValueEn ?? '[]'}
                  fields={field.listFields}
                  onChange={val => setValues(v => ({ ...v, [`${field.key}_en`]: val }))}
                />
                <div className="mt-2 flex justify-end">
                  <button
                    onClick={() => save(`${field.key}_en`)}
                    disabled={saving === `${field.key}_en`}
                    className="btn-primary text-sm px-5 py-2 disabled:opacity-50"
                  >
                    {saving === `${field.key}_en` ? '保存中...' : saved === `${field.key}_en` ? '✓ 保存しました' : '保存'}
                  </button>
                </div>
              </div>
            )}
            {'translatable' in field && field.type !== 'list' && field.translatable && (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <label className="admin-label text-gray-400">英語訳（未入力の場合は日本語が表示されます）</label>
                {field.multiline ? (
                  <textarea
                    className="admin-input min-h-[80px]"
                    value={values[`${field.key}_en`] ?? ''}
                    onChange={e => setValues(v => ({ ...v, [`${field.key}_en`]: e.target.value }))}
                  />
                ) : (
                  <input
                    type="text"
                    className="admin-input"
                    value={values[`${field.key}_en`] ?? ''}
                    onChange={e => setValues(v => ({ ...v, [`${field.key}_en`]: e.target.value }))}
                  />
                )}
                <div className="mt-2 flex justify-end">
                  <button
                    onClick={() => save(`${field.key}_en`)}
                    disabled={saving === `${field.key}_en`}
                    className="btn-primary text-sm px-5 py-2 disabled:opacity-50"
                  >
                    {saving === `${field.key}_en` ? '保存中...' : saved === `${field.key}_en` ? '✓ 保存しました' : '保存'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
