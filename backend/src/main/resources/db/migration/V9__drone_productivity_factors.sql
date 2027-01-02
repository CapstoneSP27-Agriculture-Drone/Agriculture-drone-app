-- Seed hệ số năng suất theo từng loại cây trồng (M_Thêm Drone v0.8 - CHỐT 30/12/2026)
-- Công thức: năng suất cây (ha/giờ) = năng suất phun lúa (ha/giờ) * hệ số cây
-- Giờ phun 1 ha = 1 / năng suất cây
INSERT INTO system_settings (key, value_text, value_type, description) VALUES
    ('PRODUCTIVITY_FACTOR.RICE',   '1.00', 'NUMBER', 'Hệ số năng suất phun cho cây Lúa (mốc chuẩn 1.00)'),
    ('PRODUCTIVITY_FACTOR.DURIAN', '0.10', 'NUMBER', 'Hệ số năng suất phun cho cây Sầu riêng (ước lượng)'),
    ('PRODUCTIVITY_FACTOR.MANGO',  '0.15', 'NUMBER', 'Hệ số năng suất phun cho cây Xoài (ước lượng)')
ON CONFLICT (key) DO NOTHING;
