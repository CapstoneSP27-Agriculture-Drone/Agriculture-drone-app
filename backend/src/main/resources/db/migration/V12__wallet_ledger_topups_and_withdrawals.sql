-- V12: Ví nội bộ (Khách hàng, Phi công & Ví sàn dùng chung Admin) + Sổ cái + Nạp tiền + Rút tiền

-- 1. Ví sàn dùng chung cho tất cả tài khoản Admin (singleton id = 1)
CREATE TABLE IF NOT EXISTS platform_wallet (
    id                      SMALLINT       PRIMARY KEY CHECK (id = 1),
    escrow_balance          NUMERIC(14, 0) NOT NULL DEFAULT 0,
    revenue_balance         NUMERIC(14, 0) NOT NULL DEFAULT 0,
    total_commission_earned NUMERIC(14, 0) NOT NULL DEFAULT 0,
    updated_at              TIMESTAMPTZ    NOT NULL DEFAULT now(),
    version                 BIGINT         NOT NULL DEFAULT 0
);

INSERT INTO platform_wallet (id, escrow_balance, revenue_balance, total_commission_earned, updated_at, version)
VALUES (1, 0, 0, 0, now(), 0)
ON CONFLICT (id) DO NOTHING;

-- 2. Sổ cái giao dịch ví bất biến (append-only cho CUSTOMER, PARTNER và PLATFORM)
CREATE TABLE IF NOT EXISTS wallet_transactions (
    id             UUID           PRIMARY KEY,
    user_id        UUID           REFERENCES app_users(id),
    actor_id       UUID           REFERENCES app_users(id),
    wallet_type    VARCHAR(15)    NOT NULL CHECK (wallet_type IN ('CUSTOMER', 'PARTNER', 'PLATFORM')),
    direction      VARCHAR(10)    NOT NULL CHECK (direction IN ('CREDIT', 'DEBIT')),
    category       VARCHAR(30)    NOT NULL CHECK (category IN (
        'TOPUP', 'ORDER_DEPOSIT', 'ORDER_FINAL', 'ORDER_REFUND',
        'EARNING_RELEASE', 'WITHDRAWAL_HOLD', 'WITHDRAWAL_REFUND',
        'PLATFORM_COMMISSION', 'ESCROW_IN', 'ESCROW_OUT', 'PLATFORM_WITHDRAW'
    )),
    amount         NUMERIC(14, 0) NOT NULL CHECK (amount > 0),
    balance_before NUMERIC(14, 0) NOT NULL,
    balance_after  NUMERIC(14, 0) NOT NULL,
    ref_type       VARCHAR(30),
    ref_id         UUID,
    note           TEXT,
    created_at     TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions(user_id, wallet_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_type ON wallet_transactions(wallet_type, created_at DESC);

-- 3. Giao dịch nạp tiền vào ví (Top-up)
CREATE TABLE IF NOT EXISTS wallet_topups (
    id                   UUID           PRIMARY KEY,
    user_id              UUID           NOT NULL REFERENCES app_users(id),
    amount               NUMERIC(14, 0) NOT NULL CHECK (amount > 0),
    provider             VARCHAR(20)    NOT NULL,
    gateway_ref          VARCHAR(100),
    checkout_url         TEXT,
    status               VARCHAR(20)    NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'FAILED')),
    webhook_payload_hash VARCHAR(64)    UNIQUE,
    paid_at              TIMESTAMPTZ,
    created_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
    version              BIGINT         NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_wallet_topups_user ON wallet_topups(user_id, created_at DESC);

-- 4. Yêu cầu rút tiền về tài khoản ngân hàng (có duyệt Admin)
CREATE TABLE IF NOT EXISTS withdrawal_requests (
    id                  UUID           PRIMARY KEY,
    user_id             UUID           NOT NULL REFERENCES app_users(id),
    wallet_type         VARCHAR(15)    NOT NULL CHECK (wallet_type IN ('CUSTOMER', 'PARTNER')),
    amount              NUMERIC(14, 0) NOT NULL CHECK (amount > 0),
    bank_code           VARCHAR(20)    NOT NULL,
    bank_name           VARCHAR(100)   NOT NULL,
    bank_account_number VARCHAR(30)    NOT NULL,
    bank_account_holder VARCHAR(100)   NOT NULL,
    status              VARCHAR(20)    NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'REJECTED')),
    transfer_ref        VARCHAR(100),
    review_note         TEXT,
    reviewed_by         UUID           REFERENCES app_users(id),
    reviewed_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
    version             BIGINT         NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawal_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON withdrawal_requests(user_id, created_at DESC);

-- 5. Tham số cấu hình ví
INSERT INTO system_settings (key, value_text, value_type, description) VALUES
    ('MIN_WITHDRAWAL_AMOUNT', '50000', 'NUMBER', 'Số tiền rút tối thiểu mỗi lần (VND)'),
    ('MIN_TOPUP_AMOUNT',      '10000', 'NUMBER', 'Số tiền nạp ví tối thiểu mỗi lần (VND)')
ON CONFLICT (key) DO NOTHING;
