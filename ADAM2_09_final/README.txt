ADAM2 抗菌肽整合資料庫 — 匯入包(v5,2026-12-10)

【v5 相對 v4 改了什麼】(逐筆對照原始下載檔,完整說明見 修復紀錄/T10_修正報告.md)
- 分子身分:139 個「一個分子底下混了不同化合物」(D 型位置、兩端、非標準殘基不同)依來源拆開,
  新增 213 個分子、318 筆記錄移到正確分子;依 DRAMP/CAMP 大小寫重算 stereo(928 個分子);
  補回來源有寫但空白的兩端修飾(2,289 格);同一條目因 Ⓧ/X 寫法分成兩個分子的 93 組合回
- 活性數據:每一列用 raw_text 在原文的位置重新核對對象,更正錯位的對象(溶血紅血球物種、
  同值量測配錯菌株、病毒分號段前綴、條件被當成對象等);「MIC 154mM NaCl = 12.5」這類條件數字
  被存成數值的 6 列刪除、補上 32 列正確數值;v4 空白但 DRAMP 有寫的原文 440 格匯入(新增 1,341 列)
- 16 筆完全重複記錄合併(舊編號見 已刪除記錄_對應.csv);多拆出的 8 列重複數值刪除
- 數值本身(value)沒有改任何一格;資料表結構不變
- 筆數:molecules 56,751、peptide_records 57,456、bioactivities 86,791、source_texts 21,785、
  publications 6,178、record_publications 32,263

【v4 相對 v3 改了什麼】(依第三輪審閱意見,完整說明見 修復紀錄/T8_修正報告.md)
- linear_cyclic 改成「只有主鏈頭尾相接才算 Cyclic」,重算全部分子:
  Cyclic 1,385 → 812(雙硫鍵的 1,107 個改為 Linear,cyclotide/θ-defensin 等 534 個補標 Cyclic)
- 抗腫瘤數據從 cytotoxicity 分出成 activity_type = 'anticancer'(3,754 列);
  cytotoxicity 之後只代表對正常細胞的毒性
- bioactivities 新增 target_virus:抗病毒實驗的標準化病毒名(原文寫法仍在 target)
- source_texts 新增 target_object_std:作用標的的統一詞彙(原值仍在 target_object)
- 溶血對象補回物種(808 列),例如 erythrocytes → human erythrocytes
- source_organism 拼寫統一(98 筆)、Guanidation → Guanidination(7 筆)、
  structure_description 內是活性敘述或佔位字串的清空(33 筆,原文存進 整理註記.csv)

【一鍵匯入(Windows)】
1. 整個資料夾放在一起(所有 .csv、schema.sql、import.sql、extras.sql、一鍵匯入_ADAM2.bat 要在同一層)
2. 雙擊「一鍵匯入_ADAM2.bat」
3. 輸入 Y 確認,再輸入 postgres 的密碼
4. 最後會列出 6 張表的筆數,全部顯示 OK 才代表完整匯入
5. 在 pgAdmin 對 Databases 按右鍵 > Refresh,打開 adam2
   - 會建立新的資料庫 adam2,不會動到其他資料庫;已有 adam2 會先刪除重建
   - 主機、port、使用者、資料庫名稱可在 bat 檔開頭修改

【手動匯入】
   psql -d postgres -c "CREATE DATABASE adam2"
   cd 到這個資料夾
   psql -d adam2 -f schema.sql
   psql -d adam2 -f import.sql      (最後會自動執行 extras.sql)

【內容】
- 6 張資料表:
  molecules(分子)、peptide_records(來源記錄)、bioactivities(活性數據)、source_texts(來源原文)、
  publications(論文)、record_publications(記錄↔論文)
- extras.sql:數值檢查約束、索引、檢視 v_record_evidence(依實際資料算的證據等級)
- molecules.sequence_stereo:保留 DRAMP 的大小寫序列,小寫 = D 型胺基酸
- source_texts.target_object:作用標的;原本 DBAASP 的 target_object 與 DRAMP 的 binding_target 兩欄,
  意思相同且從不同時有值,已合併成這一欄(binding_target 欄已刪除)
- 修復紀錄/(都不匯入資料庫):
  change_log.csv:每一個改動(stage 欄標示是哪一輪/哪一階段改的)
  manual_review.csv:待人工確認清單
  整理註記.csv:整理過程的中文說明(例如某欄原值被移走的原因),不放進 comments 以免網站顯示
  已刪除記錄_對應.csv:25 筆完全重複而刪除的記錄(v4 9 筆 + v5 16 筆) → 併入的記錄(網站可用來轉址)
  molecule_quality_flags.csv:非標準序列與長度分類
  最終總結報告.md:T1–T7 的完整修復說明
  T8_修正報告.md:v4(第三輪審閱)改了什麼、列數對帳表
  t8_fix.py:產生 v4 的程式(重跑結果相同)
  T10_修正報告.md:v5(逐筆對照原始下載檔)改了什麼、驗證方法、前後稽核數字
  t10_fix.py、identity.py、parse_bio.py:產生 v5 的程式;run_identity.py、audit.py、fullcmp.py、classify.py:驗證程式
  T10_稽核/:v5 的稽核報表(audit_summary.txt 等)

【查詢範例】
   在 pgAdmin 開 adam2 的 Query Tool,打開「查詢指令.sql」,反白一段按 F5
