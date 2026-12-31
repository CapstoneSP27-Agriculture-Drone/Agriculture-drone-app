-- Phiên bản 0.1 (31/12/2026) · M_Đăng kí phi công v0.10, bước 14.2 - 14.4

-- 1. Giấy phép mới chờ duyệt được lưu cạnh giấy đang dùng. Gia hạn thường giữ nguyên số giấy phép,
--    nên một số được có 1 dòng đang dùng và 1 dòng chờ duyệt. Trùng số giữa hai phi công do backend chặn.
DROP INDEX IF EXISTS uk_partner_documents_license_no;
CREATE UNIQUE INDEX uk_partner_documents_license_no
    ON partner_documents (document_type, document_no)
    WHERE document_type = 'UAV_PILOT_LICENSE' AND document_no IS NOT NULL AND deleted_at IS NULL
      AND review_status IN ('APPROVED', 'EXPIRED');
CREATE UNIQUE INDEX uk_partner_documents_pending_license_no
    ON partner_documents (document_type, document_no)
    WHERE document_type = 'UAV_PILOT_LICENSE' AND document_no IS NOT NULL AND deleted_at IS NULL
      AND review_status = 'PENDING';

-- 2. Lý do tạm ngưng: duyệt giấy phép mới chỉ tự mở lại phi công bị ngưng vì giấy phép hết hạn.
ALTER TABLE partner_profiles
    ADD COLUMN suspension_reason VARCHAR(20)
        CHECK (suspension_reason IS NULL OR suspension_reason IN ('LICENSE_EXPIRED', 'ADMIN'));
UPDATE partner_profiles
   SET suspension_reason = CASE
           WHEN verification_note LIKE 'Giấy phép điều khiển drone đã hết hạn vào ngày %' THEN 'LICENSE_EXPIRED'
           ELSE 'ADMIN' END
 WHERE operational_status = 'SUSPENDED';
