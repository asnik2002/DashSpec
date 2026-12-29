"""Static regression of test-only T-SQL safety guards. SQL execution NOT RUN."""
from pathlib import Path
import unittest

DRAFT=Path(__file__).resolve().parents[1]/"sql"/"enterprise_draft"

class DraftRefreshGuards(unittest.TestCase):
    def test_legacy_cannot_clear_shared_dirty_queue_after_multidimensional_install(self):
        sql=(DRAFT/"refresh_day.sql").read_text(encoding="utf-8")
        guard="THROW 51007,'Use multidimensional refresh'"
        self.assertIn("HAS_PERMS_BY_NAME(N'bigdata',N'SCHEMA',N'VIEW DEFINITION')",sql)
        for name in ("daily_user","daily_device"):
            self.assertLess(sql.index("OBJECT_ID(N'bigdata."+name),sql.index(guard))
        self.assertLess(sql.index(guard),sql.index("BEGIN TRANSACTION"))

    def test_both_refreshes_validate_marker_before_delete_and_acknowledge_before_commit(self):
        for name in ("refresh_day.sql","refresh_multidimensional.sql"):
            with self.subTest(name=name):
                sql=(DRAFT/name).read_text(encoding="utf-8")
                self.assertLess(sql.index("IF @@TRANCOUNT<>0"),sql.index("BEGIN TRANSACTION"))
                self.assertLess(sql.index("IF @day IS NULL"),sql.index("BEGIN TRANSACTION"))
                self.assertLess(sql.index("THROW 51008"),sql.index("DELETE FROM bigdata.daily_product"))
                self.assertIn("bigdata.day_generation WITH(UPDLOCK,HOLDLOCK)",sql)
                self.assertLess(sql.index("DELETE FROM bigdata.dirty_day"),sql.index("IF @@ROWCOUNT<>1"))
                self.assertLess(sql.index("IF @@ROWCOUNT<>1"),sql.index("COMMIT;"))
                self.assertIn("IF XACT_STATE()<>0 ROLLBACK;",sql)

    def test_writer_guards_raw_ownership_and_exact_fact_replacement_before_publish(self):
        sql=(DRAFT/"write_batch.sql").read_text(encoding="utf-8")
        self.assertLess(sql.index("@Resource=N'ds-poll-writer'"),sql.index("THROW 51010"))
        self.assertIn("GROUP BY raw_id HAVING COUNT_BIG(*)>1",sql)
        self.assertIn("b.raw_id=s.raw_id AND b.event_key<>s.event_key",sql)
        self.assertLess(sql.index("THROW 51010"),sql.index("DELETE f FROM bigdata.poll_fact"))
        self.assertIn("f.revision=s.revision",sql)
        self.assertLess(sql.index("IF @@ROWCOUNT<>@replaced THROW 51011"),sql.index("DELETE s FROM bigdata.selected_event"))
        self.assertLess(sql.index("IF @@ROWCOUNT<>@replaced THROW 51012"),sql.index("INSERT bigdata.selected_event"))
        self.assertLess(sql.index("UPDATE g SET generation"),sql.index("COMMIT;"))
        self.assertIn("IF XACT_STATE()<>0 ROLLBACK;",sql)
