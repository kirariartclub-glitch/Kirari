/* ==========================================================================
   Kirari Art Club — 會員系統設定檔（唯一要填嘅地方）
   --------------------------------------------------------------------------
   點攞呢兩個值：Supabase 後台 → 你嘅 Kirari 項目 → 左邊齒輪 Settings
   → API → 「Project URL」同「anon public」嗰條 key，逐個複製貼上嚟。
   詳細步驟睇 SETUP.md 第 4 步。

   注意：anon key 本身就係設計俾前端用嘅（保安靠 schema.sql 嘅 RLS），
   可以公開；但千祈唔好貼 service_role key 落嚟 —— 嗰條係管理員鑰匙。
   ========================================================================== */
window.KIRARI_CONFIG = {
  SUPABASE_URL: "https://dvrnyahshiuvnoediqvu.supabase.co",          // 例：https://abcdefgh.supabase.co
  SUPABASE_ANON_KEY: "sb_publishable_ukrG868rpORxFq2An8a1Aw_LS_P_NyD" // 例：eyJhbGciOi...（好長嗰串）
};
