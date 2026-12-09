-- ============================================
-- CARİ: Faturasız işlem işareti
-- Bu dosyayı Supabase Dashboard > SQL Editor'de çalıştırın.
-- İşaretli satırlar genel bakiyeye dahildir; ekranda ayrı süzülür.
-- ============================================

ALTER TABLE cari_transactions
  ADD COLUMN IF NOT EXISTS faturasiz BOOLEAN DEFAULT FALSE;
