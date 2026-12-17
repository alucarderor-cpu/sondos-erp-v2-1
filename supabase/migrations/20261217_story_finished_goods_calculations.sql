-- Story-derived finished goods metrics and idempotent story-row receipts.
BEGIN;
ALTER TABLE public.finished_goods_lots
  ADD COLUMN IF NOT EXISTS order_id integer REFERENCES public.orders(id),
  ADD COLUMN IF NOT EXISTS order_item_id integer REFERENCES public.order_items(id),
  ADD COLUMN IF NOT EXISTS square_meters numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS weight_kg numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS source_story_file_name text NOT NULL DEFAULT '';
ALTER TABLE public.finished_goods_transactions
  ADD COLUMN IF NOT EXISTS source_story_row_id bigint REFERENCES public.order_stories(id);
CREATE UNIQUE INDEX IF NOT EXISTS finished_goods_transactions_source_story_row_uidx
  ON public.finished_goods_transactions(source_story_row_id) WHERE source_story_row_id IS NOT NULL;
COMMIT;
