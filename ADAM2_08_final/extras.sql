-- ADAM2 附加約束、索引與衍生檢視(07_final)
-- 由 import.sql 最後執行。約束先 NOT VALID 再 VALIDATE:之後新增的資料也必須符合。
-- 已標 source_value_check 的列(原文本身數值無法解讀,保留原值供人工查證)不受數值約束限制。

ALTER TABLE bioactivities ADD CONSTRAINT chk_value_range
  CHECK (value IS NULL OR value_max IS NULL OR value_max >= value
         OR coalesce(value_flag, '') LIKE '%source_value_check%') NOT VALID;
ALTER TABLE bioactivities VALIDATE CONSTRAINT chk_value_range;

ALTER TABLE bioactivities ADD CONSTRAINT chk_percent_le_100
  CHECK (unit IS DISTINCT FROM '%'
         OR ((value IS NULL OR value <= 100) AND (value_max IS NULL OR value_max <= 100))
         OR coalesce(value_flag, '') LIKE '%source_value_check%') NOT VALID;
ALTER TABLE bioactivities VALIDATE CONSTRAINT chk_percent_le_100;

-- 濃度 0 是實驗的對照點(原文確實寫 0),所以允許 0,只禁止負數
ALTER TABLE bioactivities ADD CONSTRAINT chk_test_conc_nonneg
  CHECK (test_conc IS NULL OR test_conc >= 0) NOT VALID;
ALTER TABLE bioactivities VALIDATE CONSTRAINT chk_test_conc_nonneg;

CREATE INDEX ON bioactivities (activity_type);
CREATE INDEX ON bioactivities (value_flag);
CREATE INDEX ON bioactivities (target_virus);
CREATE INDEX ON peptide_records (taxon);
CREATE INDEX ON molecules (linear_cyclic);

-- 衍生證據等級:不改原本的 evidence_level,另外依實際資料算一個
CREATE VIEW v_record_evidence AS
SELECT r.adam_id,
       r.evidence_level                         AS evidence_level_source,
       coalesce(b.n, 0)                         AS n_bioactivities,
       coalesce(p.n, 0)                         AS n_publications,
       (r.patent_id IS NOT NULL)                AS has_patent,
       CASE WHEN coalesce(b.n, 0) > 0 AND coalesce(p.n, 0) > 0 THEN '有活性數據+論文'
            WHEN coalesce(b.n, 0) > 0                         THEN '有活性數據,無論文'
            WHEN coalesce(p.n, 0) > 0                         THEN '只有論文'
            WHEN r.patent_id IS NOT NULL                      THEN '只有專利'
            ELSE '無佐證資料' END              AS evidence_derived,
       (r.evidence_level = 'Experimental' AND coalesce(b.n, 0) = 0) AS experimental_without_data
FROM peptide_records r
LEFT JOIN (SELECT adam_id, count(*) n FROM bioactivities GROUP BY adam_id) b USING (adam_id)
LEFT JOIN (SELECT adam_id, count(*) n FROM record_publications GROUP BY adam_id) p USING (adam_id);
