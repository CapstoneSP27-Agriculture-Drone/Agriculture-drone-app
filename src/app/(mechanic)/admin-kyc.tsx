import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import { apiBaseUrl, getAccessToken } from '../../api/client';
import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { useAuth } from '../../stores/AuthContext';
import {
  AdminKycDocumentItem,
  AdminPartnerItem,
  listAdminPartnerDocuments,
  listAdminPartners,
  verifyAdminPartner,
} from '../../api/partner';

const palette = AuthPalettes.partner;

const DOC_TYPE_LABEL: Record<string, string> = {
  ID_FRONT: 'Mặt trước CCCD',
  ID_BACK: 'Mặt sau CCCD',
  SELFIE: 'Ảnh chân dung (Selfie)',
  LICENSE: 'Giấy phép / Đăng ký',
  OTHER: 'Giấy tờ khác',
};

export default function AdminKycScreen() {
  const layout = useResponsiveLayout();
  const { user, handleLogout } = useAuth();
  const [filter, setFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [partners, setPartners] = useState<AdminPartnerItem[]>([]);
  const [docsByPartner, setDocsByPartner] = useState<Record<string, AdminKycDocumentItem[]>>({});
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await listAdminPartners(filter, 0, 50);
      const list = page.items ?? page.content ?? [];
      setPartners(list);
      const docMap: Record<string, AdminKycDocumentItem[]> = {};
      await Promise.all(
        list.map(async (p) => {
          try {
            docMap[p.userId] = await listAdminPartnerDocuments(p.userId);
          } catch {
            docMap[p.userId] = [];
          }
        })
      );
      setDocsByPartner(docMap);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Không tải được danh sách hồ sơ KYC.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleVerify = async (partner: AdminPartnerItem, status: 'APPROVED' | 'REJECTED') => {
    setActingId(partner.userId);
    try {
      await verifyAdminPartner(partner.userId, status);
      Toast.show({
        type: status === 'APPROVED' ? 'success' : 'info',
        text1: status === 'APPROVED' ? 'Đã duyệt hồ sơ KYC!' : 'Đã từ chối hồ sơ KYC',
        text2: `${partner.fullName ?? 'Đối tác'} (${partner.phone ?? partner.userId})`,
      });
      await loadData();
    } catch (e: unknown) {
      Alert.alert('Lỗi xử lý KYC', e instanceof Error ? e.message : 'Không cập nhật được trạng thái KYC.');
    } finally {
      setActingId(null);
    }
  };

  const token = getAccessToken();

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={[s.header, layout.contentStyle, { paddingHorizontal: layout.gutter }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>FIX&GO · QUẢN TRỊ VIÊN (ADMIN)</Text>
          <Text style={s.title}>Duyệt hồ sơ KYC Đối tác</Text>
          <Text style={s.sub}>Đăng nhập: {user?.fullName ?? 'FixGo Admin'} ({user?.phone ?? 'ADMIN'})</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity style={s.iconBtn} onPress={loadData}>
            <Ionicons name="refresh" size={20} color={palette.accent} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.iconBtn, { backgroundColor: '#FEE4E2' }]}
            onPress={() =>
              Alert.alert('Đăng xuất Admin?', '', [
                { text: 'Hủy', style: 'cancel' },
                { text: 'Đăng xuất', style: 'destructive', onPress: handleLogout },
              ])
            }
          >
            <Ionicons name="log-out-outline" size={20} color="#B42318" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={[s.tabs, { paddingHorizontal: layout.gutter }]}>
        {(
          [
            { key: 'PENDING', label: 'Chờ duyệt' },
            { key: 'APPROVED', label: 'Đã duyệt' },
            { key: 'REJECTED', label: 'Từ chối' },
          ] as const
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[s.tab, active && s.tabActive]}
              onPress={() => setFilter(tab.key)}
            >
              <Text style={[s.tabText, active && s.tabTextActive]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={[s.scroll, layout.paddedContentStyle]} showsVerticalScrollIndicator={false}>
        {!!error && (
          <View style={s.errorBox}>
            <Ionicons name="alert-circle" size={18} color="#B42318" />
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}

        {loading ? (
          <View style={s.emptyBox}>
            <ActivityIndicator size="large" color={palette.accent} />
            <Text style={s.emptySub}>Đang tải danh sách hồ sơ đối tác...</Text>
          </View>
        ) : partners.length === 0 ? (
          <View style={s.emptyBox}>
            <Ionicons name="checkmark-done-circle-outline" size={42} color="#98A2B3" />
            <Text style={s.emptyTitle}>Không có hồ sơ nào ở mục này</Text>
            <Text style={s.emptySub}>Bấm nút làm mới ở góc trên khi có thợ vừa nộp KYC.</Text>
          </View>
        ) : (
          partners.map((partner) => {
            const docs = docsByPartner[partner.userId] ?? [];
            const busy = actingId === partner.userId;
            return (
              <View key={partner.userId} style={s.card}>
                <View style={s.cardHeader}>
                  <View style={s.avatar}>
                    <Ionicons
                      name={partner.partnerType === 'SHOP' ? 'storefront' : 'construct'}
                      size={22}
                      color={palette.accent}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.partnerName}>{partner.fullName ?? 'Chưa đặt tên'}</Text>
                    <Text style={s.partnerMeta}>
                      SĐT: {partner.phone ?? '—'} · {partner.partnerType === 'SHOP' ? 'Chủ tiệm' : 'Thợ cá nhân'}
                    </Text>
                    <Text style={s.partnerId} selectable>ID: {partner.userId}</Text>
                  </View>
                </View>

                <View style={s.docsSection}>
                  <Text style={s.docsHeading}>Giấy tờ đã nộp ({docs.length}/3):</Text>
                  {docs.length === 0 ? (
                    <Text style={s.docEmpty}>Chưa nộp giấy tờ KYC nào</Text>
                  ) : (
                    docs.map((doc) => {
                      const imgUri = `${apiBaseUrl}/admin/partners/${partner.userId}/documents/${doc.id}/content`;
                      return (
                        <View key={doc.id} style={{ gap: 6 }}>
                          <View style={s.docRow}>
                            <Ionicons name="document-attach-outline" size={15} color="#157347" />
                            <Text style={s.docLabel}>{DOC_TYPE_LABEL[doc.documentType] ?? doc.documentType}</Text>
                            <Text style={s.docStatus}>
                              {doc.fileAvailable === false ? 'Thiếu file trên máy chủ' : doc.reviewStatus}
                            </Text>
                          </View>
                          {doc.fileAvailable !== false && !!token && (
                            <Image
                              source={{
                                uri: imgUri,
                                headers: { Authorization: `Bearer ${token}` },
                              }}
                              style={{ width: '100%', height: 150, borderRadius: 10, backgroundColor: '#E4E7EC' }}
                              contentFit="cover"
                            />
                          )}
                        </View>
                      );
                    })
                  )}
                </View>

                <View style={s.actions}>
                  {partner.verificationStatus !== 'REJECTED' && (
                    <TouchableOpacity
                      style={[s.btn, s.rejectBtn]}
                      disabled={busy}
                      onPress={() => handleVerify(partner, 'REJECTED')}
                    >
                      <Ionicons name="close-circle-outline" size={18} color="#B42318" />
                      <Text style={s.rejectText}>Từ chối</Text>
                    </TouchableOpacity>
                  )}
                  {partner.verificationStatus !== 'APPROVED' && (
                    <TouchableOpacity
                      style={[s.btn, s.approveBtn]}
                      disabled={busy}
                      onPress={() => handleVerify(partner, 'APPROVED')}
                    >
                      <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                      <Text style={s.approveText}>{busy ? 'Đang xử lý...' : 'Duyệt KYC (APPROVE)'}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EEF2F6',
    gap: 10,
  },
  eyebrow: { color: palette.accent, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  title: { color: '#172033', fontSize: 20, fontWeight: '900', marginTop: 2 },
  sub: { color: '#5F6B7A', fontSize: 12, marginTop: 2 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: palette.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabs: { flexDirection: 'row', gap: 8, paddingTop: 12, paddingBottom: 4 },
  tab: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4E7EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: { backgroundColor: palette.accent, borderColor: palette.accent },
  tabText: { color: '#475467', fontSize: 13, fontWeight: '800' },
  tabTextActive: { color: '#FFFFFF' },
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF3F2',
    borderWidth: 1,
    borderColor: '#FECDCA',
  },
  errorText: { color: '#B42318', fontSize: 13, flex: 1 },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  emptyTitle: { color: '#172033', fontSize: 16, fontWeight: '800' },
  emptySub: { color: '#667085', fontSize: 13, textAlign: 'center' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E4E7EC',
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: palette.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerName: { color: '#172033', fontSize: 16, fontWeight: '900' },
  partnerMeta: { color: '#475467', fontSize: 13, fontWeight: '600', marginTop: 2 },
  partnerId: { color: '#667085', fontSize: 11, marginTop: 2 },
  docsSection: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  docsHeading: { color: '#344054', fontSize: 12, fontWeight: '800' },
  docEmpty: { color: '#B42318', fontSize: 12, fontStyle: 'italic' },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  docLabel: { flex: 1, color: '#172033', fontSize: 13, fontWeight: '600' },
  docStatus: { color: '#157347', fontSize: 11, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 10 },
  btn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  rejectBtn: { backgroundColor: '#FEF3F2', borderWidth: 1, borderColor: '#FECDCA' },
  rejectText: { color: '#B42318', fontSize: 13, fontWeight: '800' },
  approveBtn: { flex: 1.5, backgroundColor: '#157347' },
  approveText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});
