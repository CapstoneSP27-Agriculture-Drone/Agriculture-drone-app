import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { AgriColors } from '../../constants/theme';
import { UI } from '../../ui/tokens';

export interface ServiceAreaMapPickerProps {
  baseLat: number;
  baseLng: number;
  radiusKm: number;
  geojson?: string | null;
  onChangeArea: (next: {
    baseLat: number;
    baseLng: number;
    geojson: string | null;
  }) => void;
}

interface MapBridgePayload {
  type?: 'areaChanged';
  lat?: number;
  lng?: number;
  geojson?: string | null;
  vertexCount?: number;
}

function parsePolygonVertexCount(rawGeoJson?: string | null): number {
  if (!rawGeoJson || !rawGeoJson.trim()) return 0;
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
  initialLat: number,
  initialLng: number,
  initialRadiusKm: number,
  initialGeoJson: string | null,
): string {
  const safeLat = Number.isFinite(initialLat) ? initialLat : 10.0452;
  const safeLng = Number.isFinite(initialLng) ? initialLng : 105.7469;
  const safeRadiusM = Math.max(100, (Number.isFinite(initialRadiusKm) ? initialRadiusKm : 30) * 1000);
  const serializedGeo = JSON.stringify(initialGeoJson || null);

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
    flex: 1; border: none; padding: 8px 10px; border-radius: 8px;
    font-size: 12px; font-weight: 700; color: #374151; background: transparent;
  }
  .mode-btn.active { background: #0F766E; color: #FFFFFF; }
  .actions-row {
    display: flex; justify-content: space-between; align-items: center; gap: 6px;
  }
  .chip-group { display: flex; gap: 6px; }
  .chip-btn {
    border: 1px solid #2DD4BF; background: rgba(255,255,255,0.96); color: #0F766E;
    padding: 6px 10px; border-radius: 9px; font-size: 12px; font-weight: 700;
    box-shadow: 0 1px 4px rgba(15,23,42,0.12);
  }
  .chip-btn.danger { border-color: #FCA5A5; color: #B91C1C; }
  .hint-bar {
    position: absolute; bottom: 12px; left: 12px; right: 12px; z-index: 1000;
    background: rgba(15, 23, 42, 0.84); color: #FFFFFF; padding: 9px 12px;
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
  var centerLat = ${safeLat};
  var centerLng = ${safeLng};
  var radiusMeters = ${safeRadiusM};
  var initialRawGeo = ${serializedGeo};
  var mode = 'center';
  var isSatellite = false;
  var vertices = [];

  var map = L.map('map', { zoomControl: false }).setView([centerLat, centerLng], 11);
  L.control.zoom({ position: 'bottomright' }).addTo(map);

  var osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '© OpenStreetMap'
  }).addTo(map);
  var satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, attribution: '© Esri'
  });

  var centerMarker = L.circleMarker([centerLat, centerLng], {
    radius: 8, color: '#FFFFFF', weight: 2, fillColor: '#0F766E', fillOpacity: 1
  }).addTo(map);

  var radiusCircle = L.circle([centerLat, centerLng], {
    radius: radiusMeters, color: '#0F766E', weight: 2, fillColor: '#2DD4BF', fillOpacity: 0.20
  }).addTo(map);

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

  function updateModeUi() {
    document.getElementById('btnCenter').className = mode === 'center' ? 'mode-btn active' : 'mode-btn';
    document.getElementById('btnPolygon').className = mode === 'polygon' ? 'mode-btn active' : 'mode-btn';
    document.getElementById('polyTools').style.display = mode === 'polygon' ? 'flex' : 'none';
    document.getElementById('hint').innerText = mode === 'center'
      ? 'Chạm lên bản đồ để đặt tâm căn cứ phục vụ'
      : (vertices.length < 3
          ? 'Chạm ít nhất 3 điểm trên bản đồ để khép vùng phục vụ (' + vertices.length + '/3 điểm)'
          : 'Đã vẽ vùng phục vụ (' + vertices.length + ' đỉnh). Chạm thêm điểm để mở rộng hoặc bấm Hoàn tác.');
  }

  function redraw() {
    centerMarker.setLatLng([centerLat, centerLng]);
    radiusCircle.setLatLng([centerLat, centerLng]);
    vertexLayerGroup.clearLayers();
    polyLayer.setLatLngs(vertices);

    for (var i = 0; i < vertices.length; i++) {
      L.circleMarker(vertices[i], {
        radius: 6, color: '#0F766E', weight: 2, fillColor: '#2DD4BF', fillOpacity: 1
      }).addTo(vertexLayerGroup);
    }

    if (vertices.length >= 3) {
      radiusCircle.setStyle({ opacity: 0.35, fillOpacity: 0.05 });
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
    }
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'areaChanged',
        lat: Number(centerLat.toFixed(6)),
        lng: Number(centerLng.toFixed(6)),
        geojson: geo,
        vertexCount: vertices.length
      }));
    }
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
  } else {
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
  const [draftLat, setDraftLat] = useState(baseLat);
  const [draftLng, setDraftLng] = useState(baseLng);
  const [draftGeojson, setDraftGeojson] = useState<string | null>(geojson ?? null);

  const savedVertexCount = useMemo(() => parsePolygonVertexCount(geojson), [geojson]);

  const openPicker = () => {
    setDraftLat(Number.isFinite(baseLat) ? baseLat : 10.0452);
    setDraftLng(Number.isFinite(baseLng) ? baseLng : 105.7469);
    setDraftGeojson(geojson ?? null);
    setModalOpen(true);
  };

  const mapHtml = useMemo(
    () => buildLeafletHtml(draftLat, draftLng, radiusKm, draftGeojson),
    // Rebuild HTML only when opening the modal so pan/zoom state inside WebView isn't reset mid-gesture
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [modalOpen],
  );

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as MapBridgePayload;
      if (payload.type === 'areaChanged') {
        if (typeof payload.lat === 'number') setDraftLat(payload.lat);
        if (typeof payload.lng === 'number') setDraftLng(payload.lng);
        setDraftGeojson(payload.geojson ?? null);
      }
    } catch {
      // ignore non-json messages
    }
  };

  const handleConfirm = () => {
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
              : 'Chọn tâm căn cứ hoặc vẽ vùng trên bản đồ'}
          </Text>
          <Text style={styles.summarySub}>
            Tâm: {Number.isFinite(baseLat) ? baseLat.toFixed(4) : '--'},{' '}
            {Number.isFinite(baseLng) ? baseLng.toFixed(4) : '--'} • Bán kính: {radiusKm || 30} km
          </Text>
        </View>

        <View style={styles.openPill}>
          <Text style={styles.openPillText}>Bản đồ</Text>
          <Ionicons name="expand-outline" size={14} color="#FFFFFF" />
        </View>
      </Pressable>

      {savedVertexCount >= 3 ? (
        <Pressable
          onPress={() => onChangeArea({ baseLat, baseLng, geojson: null })}
          style={styles.clearGeoBtn}
        >
          <Ionicons name="close-circle-outline" size={15} color={UI.color.danger} />
          <Text style={styles.clearGeoText}>
            Xóa đa giác đã vẽ (chỉ dùng tâm + bán kính {radiusKm || 30} km)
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
              <WebView
                originWhitelist={['*']}
                source={{ html: mapHtml }}
                onMessage={handleWebViewMessage}
                javaScriptEnabled
                domStorageEnabled
                style={styles.webview}
              />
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
