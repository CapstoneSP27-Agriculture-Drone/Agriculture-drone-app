import {
  createElement,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import {
  GARDEN_STATUS_META,
  type GardenRecord,
  type LatLngPoint,
} from '../../features/garden/types';

export type MapLayerMode = 'satellite' | 'street';

export interface DjiFieldMapCanvasHandle {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  fitAllGardens: () => void;
  fitVertices: (vertices: LatLngPoint[]) => void;
  dropVertexAtCrosshair: () => void;
  setUserLocationMarker: (
    lat: number,
    lng: number,
    fly?: boolean,
    accuracyMeters?: number | null,
  ) => void;
}

export interface DjiFieldMapCanvasProps {
  gardens: GardenRecord[];
  selectedGardenId: string | null;
  editingGardenId?: string | null;
  layerMode: MapLayerMode;
  isDrawing: boolean;
  draftVertices: LatLngPoint[];
  onSelectGarden: (gardenId: string) => void;
  onChangeDraftVertices: (vertices: LatLngPoint[]) => void;
}

interface BridgeInboundMessage {
  type?: 'mapReady' | 'selectGarden' | 'verticesChanged';
  gardenId?: string;
  vertices?: LatLngPoint[];
}

function buildStaticCanvasHtml(): string {
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; -webkit-user-select: none; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  html, body, #map { width: 100%; height: 100%; background: #0B1726; overflow: hidden; }
  .leaflet-control-attribution { font-size: 9px; background: rgba(15,23,42,0.55) !important; color: #CBD5E1 !important; border-radius: 6px 0 0 0; }
  .leaflet-control-attribution a { color: #5EEAD4 !important; }
  .field-label-tooltip {
    background: rgba(15, 23, 42, 0.84);
    border: 1px solid #2DD4BF;
    color: #F8FAFC;
    font-size: 11px;
    font-weight: 700;
    border-radius: 8px;
    padding: 3px 7px;
    box-shadow: 0 2px 6px rgba(0,0,0,0.35);
    white-space: nowrap;
  }
  .field-label-tooltip::before { display: none; }
  .vertex-badge {
    width: 24px; height: 24px; border-radius: 12px;
    background: #0F766E; border: 2px solid #FFFFFF;
    color: #FFFFFF; font-size: 11px; font-weight: 700;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 2px 6px rgba(0,0,0,0.45);
    cursor: grab;
  }
  .gps-dot {
    width: 16px; height: 16px; border-radius: 8px;
    background: #38BDF8; border: 3px solid #FFFFFF;
    box-shadow: 0 0 0 6px rgba(56, 189, 248, 0.28);
  }
  /* Tâm ngắm DJI/XAG chính xác ở giữa màn hình khi bật chế độ đo vẽ */
  #crosshair {
    position: absolute; top: 50%; left: 50%;
    width: 52px; height: 52px;
    margin-top: -26px; margin-left: -26px;
    pointer-events: none; z-index: 900;
    display: none;
  }
  #crosshair .ring {
    position: absolute; inset: 8px;
    border: 2px solid #2DD4BF; border-radius: 50%;
    box-shadow: 0 0 8px rgba(15, 23, 42, 0.65);
  }
  #crosshair .h-line {
    position: absolute; top: 25px; left: 0; right: 0; height: 2px;
    background: linear-gradient(90deg, #2DD4BF 0%, #2DD4BF 34%, transparent 34%, transparent 66%, #2DD4BF 66%, #2DD4BF 100%);
  }
  #crosshair .v-line {
    position: absolute; left: 25px; top: 0; bottom: 0; width: 2px;
    background: linear-gradient(180deg, #2DD4BF 0%, #2DD4BF 34%, transparent 34%, transparent 66%, #2DD4BF 66%, #2DD4BF 100%);
  }
  #crosshair .dot {
    position: absolute; top: 23px; left: 23px; width: 6px; height: 6px;
    border-radius: 3px; background: #FFFFFF; border: 1.5px solid #0F766E;
  }
</style>
</head>
<body>
<div id="map"></div>
<div id="crosshair">
  <div class="ring"></div>
  <div class="h-line"></div>
  <div class="v-line"></div>
  <div class="dot"></div>
</div>
<script>
  var map = L.map('map', {
    zoomControl: false,
    attributionControl: true,
    minZoom: 4,
    maxZoom: 22,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    touchZoom: true,
    bounceAtZoomLimits: false
  }).setView([15.9, 106.8], 6);

  var satTiles = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxNativeZoom: 18, maxZoom: 22, attribution: '© Esri Satellite' }
  ).addTo(map);

  var hybridLabels = L.tileLayer(
    'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    { maxNativeZoom: 18, maxZoom: 22, opacity: 0.85 }
  ).addTo(map);

  var streetTiles = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    { maxNativeZoom: 19, maxZoom: 22, attribution: '© OpenStreetMap' }
  );

  var currentLayerMode = 'satellite';
  var isDrawing = false;
  var editingGardenId = null;
  var draftVertices = [];
  var draftShapeLayer = null;
  var gardensLayerGroup = L.layerGroup().addTo(map);
  var draftLayerGroup = L.layerGroup().addTo(map);
  var userGpsMarker = null;
  var userGpsAccuracyCircle = null;

  function postOut(payload) {
    var raw = JSON.stringify(payload);
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(raw);
    } else if (window.parent && window.parent !== window) {
      window.parent.postMessage(raw, '*');
    }
  }

  function applyLayerMode(mode) {
    if (mode === currentLayerMode) return;
    currentLayerMode = mode;
    if (mode === 'satellite') {
      if (map.hasLayer(streetTiles)) map.removeLayer(streetTiles);
      if (!map.hasLayer(satTiles)) satTiles.addTo(map);
      if (!map.hasLayer(hybridLabels)) hybridLabels.addTo(map);
    } else {
      if (map.hasLayer(satTiles)) map.removeLayer(satTiles);
      if (map.hasLayer(hybridLabels)) map.removeLayer(hybridLabels);
      if (!map.hasLayer(streetTiles)) streetTiles.addTo(map);
    }
  }

  function renderGardens(gardens, selectedId) {
    gardensLayerGroup.clearLayers();
    if (!Array.isArray(gardens)) return;

    gardens.forEach(function(g) {
      if (!Array.isArray(g.vertices) || g.vertices.length < 3) return;
      if (isDrawing && editingGardenId && g.id === editingGardenId) return;
      var latlngs = g.vertices.map(function(v) { return [v.lat, v.lng]; });
      var isSelected = g.id === selectedId;
      var strokeColor = g.mapColor || '#2DD4BF';
      var poly = L.polygon(latlngs, {
        color: isSelected ? '#FFFFFF' : strokeColor,
        weight: isSelected ? 3.5 : 2.2,
        dashArray: g.status === 'DRAFT' ? '6, 5' : null,
        fillColor: strokeColor,
        fillOpacity: isSelected ? 0.36 : 0.20
      }).addTo(gardensLayerGroup);

      var areaLabel = (typeof g.measuredAreaHa === 'number' ? g.measuredAreaHa.toFixed(2) : '0.00') + ' ha';
      poly.bindTooltip((g.name || 'Ruộng') + ' • ' + areaLabel, {
        permanent: true,
        direction: 'center',
        className: 'field-label-tooltip'
      });

      poly.on('click', function(ev) {
        if (isDrawing) return;
        L.DomEvent.stopPropagation(ev);
        postOut({ type: 'selectGarden', gardenId: g.id });
      });
    });
  }

  function renderDraft() {
    draftLayerGroup.clearLayers();
    draftShapeLayer = null;
    document.getElementById('crosshair').style.display = isDrawing ? 'block' : 'none';
    if (!isDrawing || !Array.isArray(draftVertices) || draftVertices.length === 0) {
      return;
    }

    var latlngs = draftVertices.map(function(v) { return [v.lat, v.lng]; });
    if (latlngs.length >= 3) {
      draftShapeLayer = L.polygon(latlngs, {
        color: '#2DD4BF',
        weight: 3,
        fillColor: '#0F766E',
        fillOpacity: 0.34
      }).addTo(draftLayerGroup);
    } else if (latlngs.length === 2) {
      draftShapeLayer = L.polyline(latlngs, {
        color: '#2DD4BF',
        weight: 3,
        dashArray: '6, 5'
      }).addTo(draftLayerGroup);
    }

    latlngs.forEach(function(pt, idx) {
      var icon = L.divIcon({
        className: '',
        html: '<div class="vertex-badge">' + (idx + 1) + '</div>',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      var marker = L.marker(pt, { icon: icon, draggable: true, interactive: true }).addTo(draftLayerGroup);
      marker.on('drag', function(ev) {
        var pos = ev.target.getLatLng();
        draftVertices[idx] = {
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6))
        };
        if (draftShapeLayer) {
          draftShapeLayer.setLatLngs(draftVertices.map(function(v) { return [v.lat, v.lng]; }));
        }
      });
      marker.on('dragend', function(ev) {
        var pos = ev.target.getLatLng();
        draftVertices = draftVertices.map(function(v, i) {
          return i === idx
            ? { lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) }
            : v;
        });
        renderDraft();
        postOut({ type: 'verticesChanged', vertices: draftVertices });
      });
    });
  }

  map.on('click', function(e) {
    if (!isDrawing) return;
    var nextPt = {
      lat: Number(e.latlng.lat.toFixed(6)),
      lng: Number(e.latlng.lng.toFixed(6))
    };
    draftVertices = draftVertices.concat([nextPt]);
    renderDraft();
    postOut({ type: 'verticesChanged', vertices: draftVertices });
  });

  window.__handleHostCmd = function(cmdObj) {
    if (!cmdObj || !cmdObj.cmd) return;
    if (cmdObj.cmd === 'syncState') {
      applyLayerMode(cmdObj.layerMode || 'satellite');
      isDrawing = Boolean(cmdObj.isDrawing);
      editingGardenId = cmdObj.editingGardenId || null;
      draftVertices = Array.isArray(cmdObj.draftVertices) ? cmdObj.draftVertices : [];
      renderGardens(cmdObj.gardens || [], cmdObj.selectedGardenId || null);
      renderDraft();
    } else if (cmdObj.cmd === 'flyTo') {
      if (typeof cmdObj.lat === 'number' && typeof cmdObj.lng === 'number') {
        map.flyTo([cmdObj.lat, cmdObj.lng], cmdObj.zoom || 17, { duration: 0.7 });
      }
    } else if (cmdObj.cmd === 'fitVertices') {
      var pts = Array.isArray(cmdObj.vertices) ? cmdObj.vertices : [];
      if (pts.length >= 2) {
        var bounds = L.latLngBounds(pts.map(function(p) { return [p.lat, p.lng]; }));
        map.fitBounds(bounds, { padding: [56, 56], maxZoom: 20 });
      } else if (pts.length === 1) {
        map.flyTo([pts[0].lat, pts[0].lng], 18, { duration: 0.6 });
      }
    } else if (cmdObj.cmd === 'dropCrosshairVertex') {
      if (!isDrawing) return;
      var c = map.getCenter();
      var pt = { lat: Number(c.lat.toFixed(6)), lng: Number(c.lng.toFixed(6)) };
      draftVertices = draftVertices.concat([pt]);
      renderDraft();
      postOut({ type: 'verticesChanged', vertices: draftVertices });
    } else if (cmdObj.cmd === 'setUserGps') {
      if (typeof cmdObj.lat === 'number' && typeof cmdObj.lng === 'number') {
        var gpsIcon = L.divIcon({
          className: '',
          html: '<div class="gps-dot"></div>',
          iconSize: [16, 16],
          iconAnchor: [8, 8]
        });
        if (!userGpsMarker) {
          userGpsMarker = L.marker([cmdObj.lat, cmdObj.lng], { icon: gpsIcon, interactive: false }).addTo(map);
        } else {
          userGpsMarker.setLatLng([cmdObj.lat, cmdObj.lng]);
        }
        var acc = typeof cmdObj.accuracyMeters === 'number' && cmdObj.accuracyMeters > 0
          ? cmdObj.accuracyMeters
          : 0;
        if (acc > 0) {
          if (!userGpsAccuracyCircle) {
            userGpsAccuracyCircle = L.circle([cmdObj.lat, cmdObj.lng], {
              radius: acc,
              color: '#38BDF8',
              weight: 1.5,
              fillColor: '#38BDF8',
              fillOpacity: 0.14,
              interactive: false
            }).addTo(map);
          } else {
            userGpsAccuracyCircle.setLatLng([cmdObj.lat, cmdObj.lng]);
            userGpsAccuracyCircle.setRadius(acc);
          }
        } else if (userGpsAccuracyCircle) {
          map.removeLayer(userGpsAccuracyCircle);
          userGpsAccuracyCircle = null;
        }
        if (cmdObj.fly) {
          var targetZoom = acc > 0 && acc <= 20 ? 18 : (acc > 100 ? 15 : 17);
          map.flyTo([cmdObj.lat, cmdObj.lng], targetZoom, { duration: 0.8 });
        }
      }
    }
  };

  window.addEventListener('message', function(ev) {
    try {
      var data = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
      if (data && data.cmd) window.__handleHostCmd(data);
    } catch (e) {}
  });

  setTimeout(function() {
    map.invalidateSize();
    postOut({ type: 'mapReady' });
  }, 60);
</script>
</body>
</html>`;
}

export const DjiFieldMapCanvas = forwardRef<
  DjiFieldMapCanvasHandle,
  DjiFieldMapCanvasProps
>(function DjiFieldMapCanvas(
  {
    gardens,
    selectedGardenId,
    editingGardenId = null,
    layerMode,
    isDrawing,
    draftVertices,
    onSelectGarden,
    onChangeDraftVertices,
  },
  ref,
) {
  const webViewRef = useRef<WebView<Record<string, unknown>> | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const html = useMemo(() => buildStaticCanvasHtml(), []);

  const sendCmd = useCallback((payload: Record<string, unknown>) => {
    const jsonStr = JSON.stringify(payload);
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.postMessage(jsonStr, '*');
    } else {
      webViewRef.current?.injectJavaScript(
        `window.__handleHostCmd && window.__handleHostCmd(${jsonStr}); true;`,
      );
    }
  }, []);

  const serializedGardens = useMemo(
    () =>
      gardens.map((g) => ({
        id: g.id,
        name: g.name,
        measuredAreaHa: g.measuredAreaHa,
        status: g.status,
        mapColor: GARDEN_STATUS_META[g.status].mapColor,
        vertices: g.vertices,
      })),
    [gardens],
  );

  useEffect(() => {
    if (!mapReady) return;
    sendCmd({
      cmd: 'syncState',
      gardens: serializedGardens,
      selectedGardenId,
      editingGardenId,
      layerMode,
      isDrawing,
      draftVertices,
    });
  }, [
    mapReady,
    serializedGardens,
    selectedGardenId,
    editingGardenId,
    layerMode,
    isDrawing,
    draftVertices,
    sendCmd,
  ]);

  useImperativeHandle(
    ref,
    () => ({
      flyTo: (lat, lng, zoom = 17) => {
        sendCmd({ cmd: 'flyTo', lat, lng, zoom });
      },
      fitAllGardens: () => {
        const allPts = gardens.flatMap((g) => g.vertices);
        sendCmd({ cmd: 'fitVertices', vertices: allPts });
      },
      fitVertices: (vertices) => {
        sendCmd({ cmd: 'fitVertices', vertices });
      },
      dropVertexAtCrosshair: () => {
        sendCmd({ cmd: 'dropCrosshairVertex' });
      },
      setUserLocationMarker: (lat, lng, fly = true, accuracyMeters = null) => {
        sendCmd({ cmd: 'setUserGps', lat, lng, fly, accuracyMeters });
      },
    }),
    [gardens, sendCmd],
  );

  const handleInboundRaw = useCallback(
    (raw: unknown) => {
      if (typeof raw !== 'string') return;
      try {
        const msg = JSON.parse(raw) as BridgeInboundMessage;
        if (msg.type === 'mapReady') {
          setMapReady(true);
        } else if (msg.type === 'selectGarden' && typeof msg.gardenId === 'string') {
          onSelectGarden(msg.gardenId);
        } else if (msg.type === 'verticesChanged' && Array.isArray(msg.vertices)) {
          onChangeDraftVertices(msg.vertices);
        }
      } catch {
        // ignore non-json messages
      }
    },
    [onChangeDraftVertices, onSelectGarden],
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }
    const listener = (ev: MessageEvent) => {
      handleInboundRaw(ev.data);
    };
    window.addEventListener('message', listener);
    return () => {
      window.removeEventListener('message', listener);
    };
  }, [handleInboundRaw]);

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    handleInboundRaw(event.nativeEvent.data);
  };

  return (
    <View style={styles.container}>
      {Platform.OS === 'web' ? (
        createElement('iframe', {
          ref: (el: HTMLIFrameElement | null) => {
            iframeRef.current = el;
          },
          srcDoc: html,
          title: 'Bản đồ vệ tinh quản lý thửa ruộng',
          style: { width: '100%', height: '100%', border: 'none' },
        })
      ) : (
        <WebView
          ref={(el) => {
            webViewRef.current = el;
          }}
          originWhitelist={['*']}
          source={{ html }}
          onMessage={handleWebViewMessage}
          javaScriptEnabled
          domStorageEnabled
          geolocationEnabled
          style={styles.webview}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#0B1726',
  },
  webview: {
    flex: 1,
    backgroundColor: '#0B1726',
  },
});
