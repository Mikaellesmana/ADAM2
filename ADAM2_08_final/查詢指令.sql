-- ADAM2 查詢指令(在 pgAdmin 連到 adam2 資料庫後,開 Query Tool 執行)
-- 選取一段後按 F5 只執行那一段

-- ① 一筆記錄的全部資料:把 2328 換成想看的 adam_id
SELECT m.* FROM peptide_records r JOIN molecules m ON m.molecule_id = r.molecule_id WHERE r.adam_id = 2328;
SELECT * FROM peptide_records WHERE adam_id = 2328;
SELECT bioactivity_id, assay_metric, activity_type, target, operator, value, value_max, value_error,
       unit, test_conc, test_conc_unit, value_flag
FROM bioactivities WHERE adam_id = 2328 ORDER BY bioactivity_id;
SELECT * FROM source_texts WHERE adam_id = 2328;
SELECT p.* FROM record_publications rp JOIN publications p ON p.publication_id = rp.publication_id WHERE rp.adam_id = 2328;


-- ② 活性數值與原文並排對照(檢查有沒有拆對;2328 的細胞毒性在 v3 已修正錯位)
SELECT b.bioactivity_id, b.source_field, b.assay_metric, b.target, b.operator, b.value, b.unit, s.cytotoxicity
FROM bioactivities b LEFT JOIN source_texts s ON s.adam_id = b.adam_id
WHERE b.adam_id = 2328 AND b.source_field = 'cytotoxicity'
ORDER BY b.bioactivity_id;


-- ③ 對大腸桿菌 MIC 小於 10 µg/mL 的抗菌肽(排除有品質標記的數據)
SELECT r.adam_id, r.peptide_name, m.sequence, b.target, b.operator, b.value, b.unit
FROM bioactivities b
JOIN peptide_records r ON r.adam_id = b.adam_id
JOIN molecules m ON m.molecule_id = r.molecule_id
WHERE b.assay_metric = 'MIC'
  AND b.target ILIKE 'Escherichia coli%'
  AND b.operator IN ('=', '<', '<=')
  AND b.unit = 'µg/mL'
  AND b.value < 10
  AND b.value_flag IS NULL
ORDER BY b.value
LIMIT 50;


-- ④ D 型胺基酸:有保留 D 型位置的分子(小寫 = D 型)
SELECT molecule_id, sequence, sequence_stereo, stereo
FROM molecules WHERE sequence_stereo IS NOT NULL
ORDER BY molecule_id LIMIT 50;


-- ⑤ 證據等級:原始等級寫 Experimental,但實際沒有任何活性數據的記錄
SELECT e.*, r.peptide_name
FROM v_record_evidence e JOIN peptide_records r USING (adam_id)
WHERE e.experimental_without_data
LIMIT 50;


-- ⑥ 品質標記統計(只標記、不改值;查詢時可依需要排除)
SELECT value_flag, count(*) FROM bioactivities WHERE value_flag IS NOT NULL GROUP BY 1 ORDER BY 2 DESC;


-- ⑦ 有半衰期資料的全部記錄
SELECT s.adam_id, r.peptide_name, r.source_dbs, s.half_life
FROM source_texts s JOIN peptide_records r ON r.adam_id = s.adam_id
WHERE s.half_life IS NOT NULL
ORDER BY s.adam_id;


-- ⑧ 抗癌活性(v4 從 cytotoxicity 分出來的):對腫瘤細胞株的數據
SELECT r.adam_id, r.peptide_name, b.assay_metric, b.target, b.operator, b.value, b.unit
FROM bioactivities b JOIN peptide_records r ON r.adam_id = b.adam_id
WHERE b.activity_type = 'anticancer' AND b.value_flag IS NULL
ORDER BY b.value LIMIT 50;
-- 對正常細胞的毒性仍然是 activity_type = 'cytotoxicity'


-- ⑨ 抗病毒:依標準化病毒名篩選(原文寫法仍在 target 欄)
SELECT target_virus, count(*) AS 數據筆數, count(DISTINCT adam_id) AS 記錄數
FROM bioactivities WHERE activity_type = 'antiviral' AND target_virus IS NOT NULL
GROUP BY 1 ORDER BY 2 DESC LIMIT 30;


-- ⑩ 主鏈頭尾相接的環狀肽(v4 起 Cyclic 只代表主鏈環化,雙硫鍵不算)
SELECT m.molecule_id, m.sequence, m.n_terminus, r.peptide_name
FROM molecules m JOIN peptide_records r ON r.molecule_id = m.molecule_id
WHERE m.linear_cyclic = 'Cyclic' ORDER BY m.molecule_id LIMIT 50;


-- ⑪ 各表筆數
SELECT 'molecules' AS 表, count(*) FROM molecules
UNION ALL SELECT 'peptide_records', count(*) FROM peptide_records
UNION ALL SELECT 'bioactivities', count(*) FROM bioactivities
UNION ALL SELECT 'source_texts', count(*) FROM source_texts
UNION ALL SELECT 'publications', count(*) FROM publications
UNION ALL SELECT 'record_publications', count(*) FROM record_publications;
