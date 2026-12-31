package com.droneapp.module.partner.service;

import com.droneapp.module.partner.entity.PartnerDocument;
import com.droneapp.module.partner.enums.DocumentReviewStatus;
import com.droneapp.module.partner.enums.PartnerDocumentType;
import com.droneapp.module.partner.repository.PartnerDocumentRepository;

import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * Phiên bản 0.1 (31/12/2026) · M_Đăng kí phi công v0.10, bước 14.2 - 14.4.
 * One kind of paper of one pilot: the copy in use, and the newer copy sent to replace it.
 *
 * @param current the approved (or expired) copy; before the first approval, the newest copy
 * @param update  newer copy that is waiting for an admin or was rejected; null when there is none
 */
public record DocumentSlot(PartnerDocument current, PartnerDocument update) {

    public static DocumentSlot load(PartnerDocumentRepository documents, UUID partnerId, PartnerDocumentType type) {
        List<PartnerDocument> all = documents.findByPartnerUserIdAndDeletedAtIsNullOrderByCreatedAtAsc(partnerId)
                .stream().filter(d -> d.getDocumentType() == type).toList();
        PartnerDocument current = newest(all, d -> d.getReviewStatus() == DocumentReviewStatus.APPROVED);
        if (current == null) {
            current = newest(all, d -> d.getReviewStatus() == DocumentReviewStatus.EXPIRED);
        }
        if (current == null) {
            return new DocumentSlot(newest(all, d -> true), null);
        }
        PartnerDocument inUse = current;
        PartnerDocument update = newest(all, d -> d.getReviewStatus() == DocumentReviewStatus.PENDING);
        if (update == null) {
            update = newest(all, d -> d.getReviewStatus() == DocumentReviewStatus.REJECTED
                    && d.getCreatedAt().isAfter(inUse.getCreatedAt()));
        }
        return new DocumentSlot(current, update);
    }

    /** The copy an admin has to decide on: the pending update, otherwise the copy in use. */
    public PartnerDocument toReview() {
        return hasPendingUpdate() ? update : current;
    }

    public boolean hasPendingUpdate() {
        return update != null && update.getReviewStatus() == DocumentReviewStatus.PENDING;
    }

    /** A copy that was approved once is never overwritten or rejected; a new copy is stored next to it. */
    public boolean isInUse() {
        return current != null && (current.getReviewStatus() == DocumentReviewStatus.APPROVED
                || current.getReviewStatus() == DocumentReviewStatus.EXPIRED);
    }

    private static PartnerDocument newest(List<PartnerDocument> docs, Predicate<PartnerDocument> filter) {
        return docs.stream().filter(filter).max(Comparator.comparing(PartnerDocument::getCreatedAt)).orElse(null);
    }
}
