import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Tap as TouchableOpacity } from '../../ui/Tap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import PartnerBottomNav from '../../components/PartnerBottomNav';
import { AuthPalettes } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/use-responsive-layout';
import { useAuth } from '../../stores/AuthContext';
import { InvitationsCard } from '../../components/InvitationsCard';
import { leaveShop } from '../../api/invitations';
import { devApproveMyKyc, updatePresence } from '../../api/partner';
import { currentPartnerPosition } from '../../hooks/use-partner-location';

const partnerPalette = AuthPalettes.partner;

const DOC_LABELS: Record<string, string> = {
  ID_FRONT: 'Mặt trước CCCD',
  ID_BACK: 'Mặt sau CCCD',
  SELFIE: 'Ảnh chân dung (Selfie)',
};

export default function PartnerProfileScreen() {
  const layout = useResponsiveLayout();
  const { profile, user, stats, handleLogout, refreshAccount, refreshPartner } = useAuth();
  const [approvingKyc, setApprovingKyc] = useState(false);
  const isShop = profile?.partnerType === 'SHOP';
  const roleLabel = isShop ? 'Chủ tiệm sửa xe' : profile?.partnerType === 'SHOP_STAFF' ? 'Nhân viên tiệm' : 'Thợ cá nhân';
  const isApproved = profile?.verificationStatus === 'APPROVED';
  const isRejected = profile?.verificationStatus === 'REJECTED';
  const verification = isApproved
    ? 'Hồ sơ đã được duyệt'
    : isRejected
      ? 'Hồ sơ chưa đạt — cần gửi lại giấy tờ'
      : 'Hồ sơ đang chờ duyệt';
  const verificationColor = isApproved ? '#157347' : isRejected ? '#B42318' : '#B54708';

  const handleQuickApproveKyc = async () => {
    if (approvingKyc) return;
    setApprovingKyc(true);
    try {
      await devApproveMyKyc();
      if (!isShop) {
        const pos = await currentPartnerPosition();
        await updatePresence('ONLINE', pos?.lat, pos?.lng);
      }
      await refreshPartner();
      Toast.show({ type: 'success', text1: 'Đã duyệt KYC thành công!', text2: 'Hồ sơ của bạn đã chuyển sang Đã xác minh.' });
    } catch (e: unknown) {
      Alert.alert('Không duyệt nhanh được KYC', e instanceof Error ? e.message : '');
    } finally {
      setApprovingKyc(false);
    }
  };

  const leave = () =>
    Alert.alert('Rời khỏi tiệm?', 'Bạn vẫn giữ tài khoản và có thể nhận đơn độc lập.', [
      { text: 'Ở lại', style: 'cancel' },
      { text: 'Rời khỏi tiệm', style: 'destructive', onPress: async () => { try { await leaveShop(); await refreshPartner(); await refreshAccount(); } catch (e: unknown) { Alert.alert('Không rời được tiệm', e instanceof Error ? e.message : ''); } } },
    ]);

  const logout = () => Alert.alert('Đăng xuất?', 'Bạn có chắc muốn thoát tài khoản đối tác?', [{ text: 'Hủy', style: 'cancel' }, { text: 'Đăng xuất', style: 'destructive', onPress: handleLogout }]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, layout.paddedContentStyle]} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <View style={styles.header}><View style={{ flex: 1 }}><Text style={styles.eyebrow}>FIX&GO · ĐỐI TÁC</Text><Text style={styles.title}>Hồ sơ của tôi</Text></View></View>

        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Ionicons name={isShop ? 'storefront' : 'construct'} size={29} color={partnerPalette.accent} />
            <View style={[styles.onlineDot, !isApproved && { backgroundColor: isRejected ? '#D92D20' : '#F79009' }]} />
          </View>
          <View style={styles.profileCopy}>
            <Text style={styles.name}>{profile?.fullName ?? user?.fullName ?? 'Đối tác Fix&Go'}</Text>
            <Text style={styles.role}>{roleLabel}</Text>
            <View style={styles.verifiedLine}>
              <Ionicons name={isApproved ? 'shield-checkmark' : isRejected ? 'alert-circle' : 'time-outline'} size={14} color={verificationColor} />
              <Text style={[styles.verified, { color: verificationColor }]}>{verification}</Text>
            </View>
          </View>
        </View>

        <View style={styles.statsCard}><View style={styles.statItem}><Text style={styles.statValue}>{stats?.completedTotal ?? 0}</Text><Text style={styles.statLabel}>Cuốc hoàn tất</Text></View><View style={styles.statItem}><Text style={styles.statValue}>{stats?.averageRating?.toFixed(1) ?? '—'}</Text><Text style={styles.statLabel}>Đánh giá sao</Text></View><View style={styles.statItem}><Text style={styles.statValue}>{stats?.reviewCount ?? 0}</Text><Text style={styles.statLabel}>Lượt nhận xét</Text></View></View>

        <Text style={styles.sectionTitle}>Giấy tờ xác minh (KYC)</Text>
        <View style={styles.menuCard}>
          {(['ID_FRONT', 'ID_BACK', 'SELFIE'] as const).map((docType, index, list) => {
            const doc = profile?.documents?.find((d) => d.documentType === docType);
            const statusText = !doc
              ? 'Chưa tải lên'
              : doc.reviewStatus === 'APPROVED'
                ? 'Đã xác minh'
                : doc.reviewStatus === 'REJECTED'
                  ? 'Cần chụp lại'
                  : 'Đã tải lên · Chờ duyệt';
            const statusColor = !doc || doc.reviewStatus === 'REJECTED' ? '#B42318' : doc.reviewStatus === 'APPROVED' ? '#157347' : '#B54708';
            return (
              <View key={docType} style={[styles.menuItem, index < list.length - 1 && styles.menuDivider]}>
                <View style={styles.menuIcon}><Ionicons name="id-card-outline" size={19} color={partnerPalette.accent} /></View>
                <View style={styles.menuCopy}>
                  <Text style={styles.menuLabel}>{DOC_LABELS[docType]}</Text>
                  <Text style={[styles.menuValue, { color: statusColor, fontWeight: '700' }]}>{statusText}</Text>
                </View>
              </View>
            );
          })}
        </View>
        {!isApproved && (
          <>
            <TouchableOpacity style={[styles.leaveButton, { backgroundColor: '#157347', borderColor: '#157347' }]} onPress={handleQuickApproveKyc} disabled={approvingKyc} accessibilityRole="button">
              <Ionicons name="flash" size={20} color="#FFFFFF" />
              <Text style={[styles.leaveText, { color: '#FFFFFF' }]}>{approvingKyc ? 'Đang duyệt KYC...' : '⚡ Tự duyệt nhanh KYC (Chế độ Test)'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.leaveButton} onPress={() => router.push('/(mechanic)/documents')} accessibilityRole="button">
              <Ionicons name="cloud-upload-outline" size={20} color={partnerPalette.accent} />
              <Text style={[styles.leaveText, { color: partnerPalette.accent }]}>{isRejected ? 'Gửi lại giấy tờ KYC' : 'Cập nhật / Bổ sung giấy tờ KYC'}</Text>
            </TouchableOpacity>
          </>
        )}

        <Text style={styles.sectionTitle}>Thông tin tài khoản</Text>
        <View style={styles.menuCard}>{[
          { icon: 'call-outline', label: 'Số điện thoại', value: profile?.phone ?? user?.phone ?? 'Chưa cập nhật' },
          { icon: 'briefcase-outline', label: 'Mô hình hợp tác', value: isShop ? 'Tiệm sửa xe' : 'Thợ cá nhân' },
          { icon: 'settings-outline', label: 'Dịch vụ nhận', value: `${profile?.serviceCodes?.length ?? 0} dịch vụ` },
        ].map((item, index, list) => <View key={item.label} style={[styles.menuItem, index < list.length - 1 && styles.menuDivider]}><View style={styles.menuIcon}><Ionicons name={item.icon as any} size={19} color={partnerPalette.accent} /></View><View style={styles.menuCopy}><Text style={styles.menuLabel}>{item.label}</Text><Text style={styles.menuValue}>{item.value}</Text></View></View>)}</View>

        {profile?.partnerType === 'INDIVIDUAL' && <InvitationsCard onJoined={() => void refreshAccount()} />}
        {profile?.partnerType === 'SHOP_STAFF' && (
          <TouchableOpacity style={styles.leaveButton} onPress={leave} accessibilityRole="button"><Ionicons name="exit-outline" size={20} color="#172033" /><Text style={styles.leaveText}>Rời khỏi tiệm</Text></TouchableOpacity>
        )}

        <TouchableOpacity style={styles.logoutButton} onPress={logout}><Ionicons name="log-out-outline" size={20} color="#B42318" /><Text style={styles.logoutText}>Đăng xuất tài khoản</Text></TouchableOpacity>
      </ScrollView>
      <PartnerBottomNav active="profile" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: partnerPalette.accent, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#172033', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 3 },
  editButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: partnerPalette.soft, alignItems: 'center', justifyContent: 'center' },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#EEF2F6', shadowColor: '#0F172A', shadowOpacity: 0.04, shadowRadius: 8, elevation: 2 },
  avatar: { width: 64, height: 64, borderRadius: 22, backgroundColor: partnerPalette.soft, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  onlineDot: { position: 'absolute', right: -1, bottom: -1, width: 17, height: 17, borderRadius: 9, backgroundColor: '#12B76A', borderWidth: 3, borderColor: '#FFFFFF' },
  profileCopy: { flex: 1, gap: 3 },
  name: { color: '#172033', fontSize: 18, fontWeight: '900' },
  role: { color: partnerPalette.accent, fontSize: 12, fontWeight: '800' },
  verifiedLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  verified: { flexShrink: 1, color: '#157347', fontSize: 12, fontWeight: '700' },
  statsCard: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 16, paddingVertical: 15, borderWidth: 1, borderColor: '#EEF2F6' },
  statItem: { flex: 1, alignItems: 'center', gap: 3, borderRightWidth: 1, borderRightColor: '#F1F5F9' },
  statValue: { color: partnerPalette.accent, fontSize: 20, fontWeight: '900' },
  statLabel: { color: '#5F6B7A', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  sectionTitle: { color: '#172033', fontSize: 16, fontWeight: '900', marginTop: 1 },
  menuCard: { backgroundColor: '#FFFFFF', borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: '#EEF2F6' },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 14, paddingVertical: 13 },
  menuDivider: { borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  menuIcon: { width: 35, height: 35, borderRadius: 11, backgroundColor: partnerPalette.soft, alignItems: 'center', justifyContent: 'center' },
  menuCopy: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  menuLabel: { color: '#344054', fontSize: 13, fontWeight: '800' },
  menuValue: { flexShrink: 1, textAlign: 'right', color: '#5F6B7A', fontSize: 12 },
  leaveButton: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E4E7EC' },
  leaveText: { color: '#172033', fontSize: 14, fontWeight: '800' },
  logoutButton: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1.5, borderColor: '#FECDCA' },
  logoutText: { color: '#B42318', fontSize: 14, fontWeight: '800' },
});
