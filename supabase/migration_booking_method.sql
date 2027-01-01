-- 予約方法（ホームページ・電話・FAX・メール）を、予約区分とは別の項目にする。
-- 予約区分は「一般」「リッツ」「JTB」に整理する。
-- 「団体予約」は、すでに付いている予約の記録を残すため消さない（新しい入力では選べない）。
-- Supabase Dashboard > SQL Editor で実行してください。途中で失敗したときは、何も変わりません。

begin;

alter table reservations add column if not exists booking_method text;
alter table reservations drop constraint if exists reservations_booking_method_check;
alter table reservations add constraint reservations_booking_method_check
  check (booking_method in ('homepage','phone','fax','email'));

do $$
declare
  general_id uuid;
begin
  select id into general_id from reservation_categories
    where name in ('一般','一般予約') order by sort_order limit 1;
  if general_id is null then
    raise exception '「一般予約」の区分が見つかりません';
  end if;

  -- 予約サイトからの予約 → 予約方法「ホームページ」・区分「一般」
  update reservations set booking_method = 'homepage'
    where booking_method is null
      and (auto_reply_sent or category_id in (select id from reservation_categories where name = '予約サイト'));
  update reservations set category_id = general_id
    where category_id in (select id from reservation_categories where name = '予約サイト');
  delete from reservation_categories where name = '予約サイト';

  -- 予約サイトからの予約に自動で付く区分（is_default）は「一般」にする
  update reservation_categories set is_default = (id = general_id);

  update reservation_categories set name = '一般',   sort_order = 1 where id = general_id;
  update reservation_categories set name = 'リッツ', sort_order = 2 where name = 'リッツ予約';
  update reservation_categories set name = 'JTB',    sort_order = 3 where name = 'JTB予約';
  update reservation_categories set sort_order = 4 where name = '団体予約';
end $$;

commit;

notify pgrst, 'reload schema';

-- 結果の確認（区分ごと・予約方法ごとの件数）
select c.name as 区分, r.booking_method as 予約方法, count(r.id) as 件数
from reservation_categories c left join reservations r on r.category_id = c.id
group by c.name, c.sort_order, r.booking_method order by c.sort_order;
