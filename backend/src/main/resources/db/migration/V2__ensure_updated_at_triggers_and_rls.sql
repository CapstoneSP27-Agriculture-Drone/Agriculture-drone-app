-- 1. Đảm bảo trigger updated_at có mặt trên mọi bảng của schema hiện tại
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN
        SELECT c.table_name
          FROM information_schema.columns c
          JOIN information_schema.tables t
            ON t.table_schema = c.table_schema AND t.table_name = c.table_name
         WHERE c.table_schema = current_schema()
           AND c.column_name = 'updated_at'
           AND t.table_type = 'BASE TABLE'
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I.%I',
            r.table_name, current_schema(), r.table_name
        );
        EXECUTE format(
            'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I.%I FOR EACH ROW EXECUTE FUNCTION %I.fn_set_updated_at()',
            r.table_name, current_schema(), r.table_name, current_schema()
        );
    END LOOP;
END $$;

-- 2. Đảm bảo mọi bảng nghiệp vụ trong schema hiện tại đều bật RLS
DO $$
DECLARE r RECORD;
BEGIN
    FOR r IN
        SELECT tablename FROM pg_tables
         WHERE schemaname = current_schema()
           AND tablename NOT IN ('spatial_ref_sys', 'flyway_schema_history')
    LOOP
        EXECUTE format(
            'ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',
            current_schema(), r.tablename
        );
    END LOOP;
END $$;