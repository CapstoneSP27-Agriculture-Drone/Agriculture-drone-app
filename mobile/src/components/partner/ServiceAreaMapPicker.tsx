import { Ionicons } from '@expo/vector-icons';
import { createElement, useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { AgriColors } from '../../constants/theme';
import { UI } from '../../ui/tokens';

const AUTO_CIRCLE_SEGMENTS = 32;
const EARTH_RADIUS_KM = 6371.0088;

export interface ServiceAreaMapPickerProps {
  baseLat: number | null;
  baseLng: number | null;
  radiusKm: number | null;
  geojson?: string | null;
  onChangeArea: (next: {
    baseLat: number;
    baseLng: number;
    geojson: string | null;
  }) => void;
}

interface MapBridgePayload {
  type?: 'areaChanged';
  hasCenter?: boolean;
  lat?: number | null;
  lng?: number | null;
  geojson?: string | null;
  vertexCount?: number;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Nhận diện đa giác 32 cạnh được Backend/Mobile tự động quy đổi từ hình tròn (Tâm + Bán kính),
 * giúp khi mở lại form vẫn giữ đúng chế độ "Chọn tâm & bán kính" thay vì hiểu nhầm là đa giác vẽ tay.
 */
export function isGeneratedCircleGeoJson(
  rawGeoJson?: string | null,
  centerLat?: number | null,
  centerLng?: number | null,
  radiusKm?: number | null,
): boolean {
  if (
    !rawGeoJson ||
    centerLat == null ||
    centerLng == null ||
    !Number.isFinite(centerLat) ||
    !Number.isFinite(centerLng)
  ) {
    return false;
  }
  try {
    const parsed = JSON.parse(rawGeoJson) as {
      type?: string;
      coordinates?: number[][][];
    };
    if (parsed.type !== 'Polygon' || !Array.isArray(parsed.coordinates?.[0])) {
      return false;
    }
    const ring = parsed.coordinates[0];
    if (ring.length !== AUTO_CIRCLE_SEGMENTS + 1) {
      return false;
    }
    const distances: number[] = [];
    for (let i = 0; i < AUTO_CIRCLE_SEGMENTS; i += 1) {
      const pt = ring[i];
      if (!Array.isArray(pt) || pt.length < 2) return false;
      distances.push(haversineKm(centerLat, centerLng, pt[1], pt[0]));
    }
    const avg = distances.reduce((acc, d) => acc + d, 0) / distances.length;
    if (avg <= 0) return false;
    if (radiusKm != null && Number.isFinite(radiusKm) && radiusKm > 0) {
      if (Math.abs(avg - radiusKm) / radiusKm > 0.06) {
        return false;
      }
    }
    return distances.every((d) => Math.abs(d - avg) / avg <= 0.04);
  } catch {
    return false;
  }
}

export function buildCirclePolygonGeoJson(
  centerLat: number,
  centerLng: number,
  radiusKm: number,
): string {
  const latRad = (centerLat * Math.PI) / 180;
  const cosLat = Math.max(0.01, Math.cos(latRad));
  const angularDist = radiusKm / EARTH_RADIUS_KM;
  const ring: [number, number][] = [];

  for (let i = 0; i < AUTO_CIRCLE_SEGMENTS; i += 1) {
    const bearing = (2 * Math.PI * i) / AUTO_CIRCLE_SEGMENTS;
    const dLat = (angularDist * Math.cos(bearing) * 180) / Math.PI;
    const dLng = ((angularDist * Math.sin(bearing)) / cosLat) * (180 / Math.PI);
    const ptLat = Math.max(-89.9999, Math.min(89.9999, Number((centerLat + dLat).toFixed(6))));
    const ptLng = Math.max(-179.9999, Math.min(179.9999, Number((centerLng + dLng).toFixed(6))));
    ring.push([ptLng, ptLat]);
  }
  ring.push([ring[0][0], ring[0][1]]);

  return JSON.stringify({
    type: 'Polygon',
    coordinates: [ring],
  });
}

function parseCustomPolygonVertexCount(
  rawGeoJson?: string | null,
  centerLat?: number | null,
  centerLng?: number | null,
  radiusKm?: number | null,
): number {
  if (!rawGeoJson || !rawGeoJson.trim()) return 0;
  if (isGeneratedCircleGeoJson(rawGeoJson, centerLat, centerLng, radiusKm)) {
    return 0;
  }
  try {
    const parsed = JSON.parse(rawGeoJson) as {
      type?: string;
      coordinates?: number[][][];
    };
    if (parsed.type === 'Polygon' && Array.isArray(parsed.coordinates?.[0])) {
      const ring = parsed.coordinates[0];
      return ring.length > 1 ? ring.length - 1 : ring.length;
    }
  } catch {
    // ignore malformed json
  }
  return 0;
}

function buildLeafletHtml(
  initialLat: number | null,
  initialLng: number | null,
  initialRadiusKm: number | null,
  initialCustomGeoJson: string | null,
): string {
  const hasInitialCenter =
    initialLat != null &&
    initialLng != null &&
    Number.isFinite(initialLat) &&
    Number.isFinite(initialLng);
  // Khung nhìn ban đầu bao quát bản đồ Việt Nam nếu người dùng chưa chấm điểm nào (không gán cứng tọa độ)
  const viewLat = hasInitialCenter ? initialLat : 14.0583;
  const viewLng = hasInitialCenter ? initialLng : 108.2772;
  const viewZoom = hasInitialCenter ? 11 : 6;
  const safeRadiusM = Math.max(
    100,
    (initialRadiusKm != null && Number.isFinite(initialRadiusKm) && initialRadiusKm > 0
      ? initialRadiusKm
      : 20) * 1000,
  );
  const serializedGeo = JSON.stringify(initialCustomGeoJson || null);

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  html, body, #map { width: 100%; height: 100%; background: #E5E7EB; }
  .toolbar {
    position: absolute; top: 10px; left: 10px; right: 10px; z-index: 1000;
    display: flex; flex-direction: column; gap: 8px;
  }
  .mode-row {
    display: flex; gap: 6px; background: rgba(255,255,255,0.96);
    padding: 5px; border-radius: 12px; box-shadow: 0 2px 8px rgba(15,23,42,0.14);
  }
  .mode-btn {
    flex: 1; border: none; padding: 8px 10px; border-radius: 8px; cursor: pointer;
    font-size: 12px; font-weight: 700; color: #374151; background: transparent;
  }
  .mode-btn.active { background: #0F766E; color: #FFFFFF; }
  .actions-row {
    display: flex; justify-content: space-between; align-items: center; gap: 6px;
  }
  .chip-group { display: flex; gap: 6px; }
  .chip-btn {
    border: 1px solid #2DD4BF; background: rgba(255,255,255,0.96); color: #0F766E;
    padding: 6px 10px; border-radius: 9px; font-size: 12px; font-weight: 700; cursor: pointer;
    box-shadow: 0 1px 4px rgba(15,23,42,0.12);
  }
  .chip-btn.danger { border-color: #FCA5A5; color: #B91C1C; }
  .hint-bar {
    position: absolute; bottom: 12px; left: 12px; right: 12px; z-index: 1000;
    background: rgba(15, 23, 42, 0.86); color: #FFFFFF; padding: 9px 12px;
    border-radius: 10px; font-size: 12px; line-height: 1.4; text-align: center;
  }
</style>
</head>
<body>
<div class="toolbar">
  <div class="mode-row">
    <button id="btnCenter" class="mode-btn active" onclick="setMode('center')">Chọn tâm & bán kính</button>
    <button id="btnPolygon" class="mode-btn" onclick="setMode('polygon')">Vẽ đa giác vùng phục vụ</button>
  </div>
  <div class="actions-row">
    <div class="chip-group">
      <button id="btnSat" class="chip-btn" onclick="toggleLayer()">Vệ tinh</button>
      <button id="btnLocate" class="chip-btn" onclick="locateBrowserGps()">Vị trí của tôi</button>
    </div>
    <div id="polyTools" class="chip-group" style="display:none;">
      <button class="chip-btn" onclick="undoVertex()">Hoàn tác</button>
      <button class="chip-btn danger" onclick="clearPolygon()">Xóa vùng</button>
    </div>
  </div>
</div>
<div id="map"></div>
<div id="hint" class="hint-bar">Chạm lên bản đồ để đặt tâm khu vực phục vụ</div>

<script>
  var hasCenter = ${hasInitialCenter ? 'true' : 'false'};
  var centerLat = ${hasInitialCenter ? initialLat : 'null'};
  var centerLng = ${hasInitialCenter ? initialLng : 'null'};
  var radiusMeters = ${safeRadiusM};
  var initialRawGeo = ${serializedGeo};
  var mode = 'center';
  var isSatellite = false;
  var vertices = [];

  var map = L.map('map', { zoomControl: false }).setView([${viewLat}, ${viewLng}], ${viewZoom});
  L.control.zoom({ position: 'bottomright' }).addTo(map);

  var osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '© OpenStreetMap'
  }).addTo(map);
  var satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, attribution: '© Esri'
  });

  var centerMarker = L.circleMarker([${viewLat}, ${viewLng}], {
    radius: 8, color: '#FFFFFF', weight: 2, fillColor: '#0F766E', fillOpacity: 1
  });

  var radiusCircle = L.circle([${viewLat}, ${viewLng}], {
    radius: radiusMeters, color: '#0F766E', weight: 2, fillColor: '#2DD4BF', fillOpacity: 0.20
  });

  var polyLayer = L.polygon([], {
    color: '#0F766E', weight: 2.5, fillColor: '#2DD4BF', fillOpacity: 0.28
  }).addTo(map);
  var vertexLayerGroup = L.layerGroup().addTo(map);

  if (initialRawGeo) {
    try {
      var parsed = JSON.parse(initialRawGeo);
      if (parsed && parsed.type === 'Polygon' && parsed.coordinates && parsed.coordinates[0]) {
        var ring = parsed.coordinates[0];
        var limit = ring.length > 1 ? ring.length - 1 : ring.length;
        for (var i = 0; i < limit; i++) {
          vertices.push([ring[i][1], ring[i][0]]);
        }
        if (vertices.length >= 3) {
          mode = 'polygon';
        }
      }
    } catch (e) {}
  }

  function postBridge(payload) {
    var raw = JSON.stringify(payload);
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(raw);
    } else if (window.parent && window.parent !== window) {
      window.parent.postMessage(raw, '*');
    }
  }

  function updateModeUi() {
    document.getElementById('btnCenter').className = mode === 'center' ? 'mode-btn active' : 'mode-btn';
    document.getElementById('btnPolygon').className = mode === 'polygon' ? 'mode-btn active' : 'mode-btn';
    document.getElementById('polyTools').style.display = mode === 'polygon' ? 'flex' : 'none';
    if (mode === 'center') {
      document.getElementById('hint').innerText = hasCenter
        ? 'Đã chọn tâm (' + centerLat.toFixed(4) + ', ' + centerLng.toFixed(4) + '). Chạm điểm khác để dời tâm.'
        : 'Chạm lên bản đồ hoặc bấm "Vị trí của tôi" để đặt tâm căn cứ phục vụ';
    } else {
      document.getElementById('hint').innerText = vertices.length < 3
        ? 'Chạm ít nhất 3 điểm trên bản đồ để khép vùng phục vụ (' + vertices.length + '/3 điểm)'
        : 'Đã vẽ vùng phục vụ (' + vertices.length + ' đỉnh). Chạm thêm điểm để mở rộng hoặc bấm Hoàn tác.';
    }
  }

  function redraw() {
    if (hasCenter && centerLat !== null && centerLng !== null) {
      centerMarker.setLatLng([centerLat, centerLng]);
      radiusCircle.setLatLng([centerLat, centerLng]);
      if (!map.hasLayer(centerMarker)) centerMarker.addTo(map);
      if (!map.hasLayer(radiusCircle)) radiusCircle.addTo(map);
    } else {
      if (map.hasLayer(centerMarker)) map.removeLayer(centerMarker);
      if (map.hasLayer(radiusCircle)) map.removeLayer(radiusCircle);
    }

    vertexLayerGroup.clearLayers();
    polyLayer.setLatLngs(vertices);

    for (var i = 0; i < vertices.length; i++) {
      L.circleMarker(vertices[i], {
        radius: 6, color: '#0F766E', weight: 2, fillColor: '#2DD4BF', fillOpacity: 1
      }).addTo(vertexLayerGroup);
    }

    if (vertices.length >= 3) {
      radiusCircle.setStyle({ opacity: 0.30, fillOpacity: 0.04 });
    } else {
      radiusCircle.setStyle({ opacity: 1, fillOpacity: 0.20 });
    }
    updateModeUi();
  }

  function emitChange() {
    var geo = null;
    if (vertices.length >= 3) {
      var ring = vertices.map(function(v) { return [Number(v[1].toFixed(6)), Number(v[0].toFixed(6))]; });
      ring.push([ring[0][0], ring[0][1]]);
      geo = JSON.stringify({ type: 'Polygon', coordinates: [ring] });

      var sumLat = 0, sumLng = 0;
      for (var i = 0; i < vertices.length; i++) {
        sumLat += vertices[i][0];
        sumLng += vertices[i][1];
      }
      centerLat = Number((sumLat / vertices.length).toFixed(6));
      centerLng = Number((sumLng / vertices.length).toFixed(6));
      hasCenter = true;
    }
    postBridge({
      type: 'areaChanged',
      hasCenter: hasCenter,
      lat: hasCenter && centerLat !== null ? Number(centerLat.toFixed(6)) : null,
      lng: hasCenter && centerLng !== null ? Number(centerLng.toFixed(6)) : null,
      geojson: geo,
      vertexCount: vertices.length
    });
  }

  function setMode(nextMode) {
    mode = nextMode;
    updateModeUi();
  }

  function toggleLayer() {
    isSatellite = !isSatellite;
    if (isSatellite) {
      map.removeLayer(osmLayer);
      satLayer.addTo(map);
      document.getElementById('btnSat').innerText = 'Bản đồ thường';
    } else {
      map.removeLayer(satLayer);
      osmLayer.addTo(map);
      document.getElementById('btnSat').innerText = 'Vệ tinh';
    }
  }

  function locateBrowserGps() {
    if (!navigator.geolocation) {
      document.getElementById('hint').innerText = 'Thiết bị không hỗ trợ định vị trực tiếp trên bản đồ. Hãy chạm chọn điểm.';
      return;
    }
    document.getElementById('hint').innerText = 'Đang xác định tọa độ GPS hiện tại...';
    navigator.geolocation.getCurrentPosition(
      function(pos) {
        centerLat = Number(pos.coords.latitude.toFixed(6));
        centerLng = Number(pos.coords.longitude.toFixed(6));
        hasCenter = true;
        map.setView([centerLat, centerLng], 12);
        redraw();
        emitChange();
      },
      function() {
        document.getElementById('hint').innerText = 'Không lấy được GPS. Hãy chạm trực tiếp lên bản đồ để chọn vị trí.';
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function undoVertex() {
    if (vertices.length > 0) {
      vertices.pop();
      redraw();
      emitChange();
    }
  }

  function clearPolygon() {
    vertices = [];
    redraw();
    emitChange();
  }

  map.on('click', function(e) {
    if (mode === 'center') {
      centerLat = Number(e.latlng.lat.toFixed(6));
      centerLng = Number(e.latlng.lng.toFixed(6));
      hasCenter = true;
      redraw();
      emitChange();
    } else {
      vertices.push([Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]);
      redraw();
      emitChange();
    }
  });

  redraw();
  if (vertices.length >= 3) {
    map.fitBounds(polyLayer.getBounds(), { padding: [40, 40] });
  } else if (hasCenter) {
    map.fitBounds(radiusCircle.getBounds(), { padding: [30, 30] });
  }
</script>
</body>
</html>`;
}

export function ServiceAreaMapPicker({
  baseLat,
  baseLng,
  radiusKm,
  geojson,
  onChangeArea,
}: ServiceAreaMapPickerProps) {
  const [modalOpen, setModalOpen] = useState(false);

  const hasSavedCenter =
    baseLat != null && baseLng != null && Number.isFinite(baseLat) && Number.isFinite(baseLng);

  const customGeoJson = useMemo(
    () => (isGeneratedCircleGeoJson(geojson, baseLat, baseLng, radiusKm) ? null : (geojson ?? null)),
    [geojson, baseLat, baseLng, radiusKm],
  );

  const savedVertexCount = useMemo(
    () => parseCustomPolygonVertexCount(geojson, baseLat, baseLng, radiusKm),
    [geojson, baseLat, baseLng, radiusKm],
  );

  const [draftLat, setDraftLat] = useState<number | null>(hasSavedCenter ? baseLat : null);
  const [draftLng, setDraftLng] = useState<number | null>(hasSavedCenter ? baseLng : null);
  const [draftGeojson, setDraftGeojson] = useState<string | null>(customGeoJson);

  const applyBridgePayload = (rawData: unknown) => {
    if (typeof rawData !== 'string') return;
    try {
      const payload = JSON.parse(rawData) as MapBridgePayload;
      if (payload.type === 'areaChanged') {
        setDraftLat(typeof payload.lat === 'number' && Number.isFinite(payload.lat) ? payload.lat : null);
        setDraftLng(typeof payload.lng === 'number' && Number.isFinite(payload.lng) ? payload.lng : null);
        setDraftGeojson(payload.geojson ?? null);
      }
    } catch {
      // ignore non-json messages
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || !modalOpen || typeof window === 'undefined') {
      return;
    }
    const onWindowMessage = (ev: MessageEvent) => {
      applyBridgePayload(ev.data);
    };
    window.addEventListener('message', onWindowMessage);
    return () => {
      window.removeEventListener('message', onWindowMessage);
    };
  }, [modalOpen]);

  const openPicker = () => {
    setDraftLat(hasSavedCenter ? baseLat : null);
    setDraftLng(hasSavedCenter ? baseLng : null);
    setDraftGeojson(customGeoJson);
    setModalOpen(true);
  };

  const mapHtml = useMemo(
    () => buildLeafletHtml(draftLat, draftLng, radiusKm, draftGeojson),
    // Chỉ dựng lại HTML khi mở modal để giữ nguyên thao tác kéo/zoom bên trong bản đồ
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [modalOpen],
  );

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    applyBridgePayload(event.nativeEvent.data);
  };

  const handleConfirm = () => {
    if (draftLat == null || draftLng == null || !Number.isFinite(draftLat) || !Number.isFinite(draftLng)) {
      Toast.show({
        type: 'info',
        text1: 'Chưa chọn vị trí trên bản đồ',
        text2: 'Hãy chạm chọn điểm tâm hoặc vẽ ít nhất 3 điểm đa giác trước khi bấm Xong.',
      });
      return;
    }
    onChangeArea({
      baseLat: draftLat,
      baseLng: draftLng,
      geojson: draftGeojson,
    });
    setModalOpen(false);
  };

  return (
    <View style={styles.wrapper}>
      <Pressable
        onPress={openPicker}
        style={({ pressed }) => [styles.summaryBox, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Mở bản đồ chọn hoặc vẽ khu vực phục vụ"
      >
        <View style={styles.summaryIcon}>
          <Ionicons name="map-outline" size={22} color={AgriColors.primary} />
        </View>

        <View style={styles.summaryTextWrap}>
          <Text style={styles.summaryTitle}>
            {savedVertexCount >= 3
              ? `Đã vẽ vùng đa giác (${savedVertexCount} đỉnh)`
              : hasSavedCenter
                ? 'Đã chọn tâm khu vực phục vụ'
                : 'Chưa chọn khu vực phục vụ'}
          </Text>
          <Text style={styles.summarySub}>
            {hasSavedCenter
              ? `Tâm: ${baseLat!.toFixed(4)}, ${baseLng!.toFixed(4)}${
                  radiusKm != null && radiusKm > 0 ? ` • Bán kính: ${radiusKm} km` : ''
                }`
              : 'Bấm Bản đồ để chấm tâm căn cứ hoặc vẽ vùng hoạt động'}
          </Text>
        </View>

        <View style={styles.openPill}>
          <Text style={styles.openPillText}>Bản đồ</Text>
          <Ionicons name="expand-outline" size={14} color="#FFFFFF" />
        </View>
      </Pressable>

      {savedVertexCount >= 3 && hasSavedCenter ? (
        <Pressable
          onPress={() => onChangeArea({ baseLat: baseLat!, baseLng: baseLng!, geojson: null })}
          style={styles.clearGeoBtn}
        >
          <Ionicons name="close-circle-outline" size={15} color={UI.color.danger} />
          <Text style={styles.clearGeoText}>
            Xóa đa giác vẽ tay (chuyển về hình tròn theo tâm + bán kính)
          </Text>
        </Pressable>
      ) : null}

      <Modal
        visible={modalOpen}
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <Pressable
              onPress={() => setModalOpen(false)}
              style={styles.modalCancelBtn}
              accessibilityRole="button"
              accessibilityLabel="Đóng bản đồ"
            >
              <Text style={styles.modalCancelText}>Hủy</Text>
            </Pressable>

            <Text style={styles.modalTitle} numberOfLines={1}>
              Chọn / Vẽ khu vực phục vụ
            </Text>

            <Pressable
              onPress={handleConfirm}
              style={styles.modalConfirmBtn}
              accessibilityRole="button"
              accessibilityLabel="Xác nhận khu vực phục vụ"
            >
              <Text style={styles.modalConfirmText}>Xong</Text>
            </Pressable>
          </View>

          <View style={styles.mapContainer}>
            {modalOpen ? (
              Platform.OS === 'web' ? (
                createElement('iframe', {
                  srcDoc: mapHtml,
                  title: 'Bản đồ chọn khu vực phục vụ',
                  style: { width: '100%', height: '100%', border: 'none' },
                })
              ) : (
                <WebView
                  originWhitelist={['*']}
                  source={{ html: mapHtml }}
                  onMessage={handleWebViewMessage}
                  geolocationEnabled
                  javaScriptEnabled
                  domStorageEnabled
                  style={styles.webview}
                />
              )
            ) : null}
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  summaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#F0FDFA',
    borderWidth: 1.5,
    borderColor: '#2DD4BF',
  },
  summaryIcon: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  summaryTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  summarySub: {
    fontSize: 12,
    color: '#4B5563',
  },
  openPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: AgriColors.primary,
  },
  openPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  clearGeoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingVertical: 2,
  },
  clearGeoText: {
    fontSize: 12,
    fontWeight: '600',
    color: UI.color.danger,
  },
  modalSafe: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  modalCancelBtn: {
    minWidth: 56,
    minHeight: 38,
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
  },
  modalTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  modalConfirmBtn: {
    minWidth: 64,
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: AgriColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  mapContainer: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
  pressed: {
    opacity: 0.82,
  },
});
