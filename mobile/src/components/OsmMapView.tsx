import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { WebView, type WebViewProps } from 'react-native-webview';

// RN 0.88 / webview 14 type WebView as a function component without ref; runtime still forwards the ref.
const RefWebView = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebView> }>;

export interface OsmRegion {
    latitude: number;
    longitude: number;
    latitudeDelta?: number;
    longitudeDelta?: number;
}

export interface OsmMarkerItem {
    id: string;
    latitude: number;
    longitude: number;
    title?: string;
    color?: string;
}

export interface OsmMapViewHandle {
    animateToRegion: (region: OsmRegion, durationMs?: number) => void;
}

export interface OsmMapViewProps {
    style?: StyleProp<ViewStyle>;
    initialRegion: OsmRegion;
    markers?: OsmMarkerItem[];
    showRouteLine?: boolean;
    zoomEnabled?: boolean;
    scrollEnabled?: boolean;
}

function deltaToZoom(delta = 0.012): number {
    if (!Number.isFinite(delta) || delta <= 0) return 15;
    const z = Math.round(Math.log2(360 / delta));
    return Math.max(3, Math.min(18, z));
}

function buildLeafletHtml(
    initialRegion: OsmRegion,
    initialMarkers: OsmMarkerItem[],
    showRouteLine: boolean,
    zoomEnabled: boolean,
    scrollEnabled: boolean,
): string {
    const lat = Number.isFinite(initialRegion.latitude) ? initialRegion.latitude : 10.87;
    const lng = Number.isFinite(initialRegion.longitude) ? initialRegion.longitude : 106.803;
    const zoom = deltaToZoom(initialRegion.latitudeDelta);
    const payload = JSON.stringify({
        lat,
        lng,
        zoom,
        markers: initialMarkers,
        showRouteLine,
        zoomEnabled,
        scrollEnabled,
    });

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body, #map { width: 100%; height: 100%; background: #E8F0EA; overflow: hidden; }
    .leaflet-control-attribution { font-size: 9px !important; opacity: 0.75; }
    .fixgo-pin {
      width: 34px;
      height: 34px;
      border-radius: 17px;
      border: 3.5px solid rgba(255,255,255,0.92);
      box-shadow: 0 4px 10px rgba(15, 23, 42, 0.28);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .fixgo-pin-inner {
      width: 10px;
      height: 10px;
      border-radius: 5px;
      background: #FFFFFF;
    }
    .fixgo-pin-wrap {
      position: relative;
      width: 34px;
      height: 34px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .fixgo-pin-pulse {
      position: absolute;
      width: 58px;
      height: 58px;
      border-radius: 29px;
      background: rgba(230, 81, 0, 0.24);
      border: 1.5px solid rgba(230, 81, 0, 0.45);
      animation: fixgoPulse 2s ease-out infinite;
      pointer-events: none;
    }
    @keyframes fixgoPulse {
      0% { transform: scale(0.55); opacity: 0.9; }
      100% { transform: scale(1.55); opacity: 0; }
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    (function() {
      var cfg = ${payload};
      var map = L.map('map', {
        zoomControl: false,
        dragging: cfg.scrollEnabled !== false,
        touchZoom: cfg.zoomEnabled !== false,
        scrollWheelZoom: cfg.zoomEnabled !== false,
        doubleClickZoom: cfg.zoomEnabled !== false
      }).setView([cfg.lat, cfg.lng], cfg.zoom);

      // Lớp bản đồ gốc OpenStreetMap (Chuẩn, miễn phí, chi tiết đường phố)
      var osmLayer = L.tileLayer(
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors'
        }
      ).addTo(map);

      // Lớp dự phòng (Fallback): Lấy mảnh bản đồ nền Google Maps (XYZ) nếu mạng VN chặn OSM
      var fallbackLoaded = false;
      osmLayer.on('tileerror', function() {
        if (!fallbackLoaded) {
          fallbackLoaded = true;
          L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
            maxZoom: 20,
            attribution: 'Map data &copy; Google'
          }).addTo(map);
        }
      });

      var layerGroup = L.layerGroup().addTo(map);

      function makeIcon(color, isCustomer) {
        var bg = color || '#E65100';
        var pulseHtml = isCustomer ? '<div class="fixgo-pin-pulse"></div>' : '';
        return L.divIcon({
          className: '',
          html: '<div class="fixgo-pin-wrap">' + pulseHtml + '<div class="fixgo-pin" style="background:' + bg + '"><div class="fixgo-pin-inner"></div></div></div>',
          iconSize: [34, 34],
          iconAnchor: [17, 17],
          popupAnchor: [0, -17]
        });
      }

      function renderMarkers(markers, showRoute) {
        layerGroup.clearLayers();
        if (!Array.isArray(markers)) return;
        var pts = [];
        for (var i = 0; i < markers.length; i++) {
          var m = markers[i];
          if (typeof m.latitude !== 'number' || typeof m.longitude !== 'number') continue;
          pts.push([m.latitude, m.longitude]);
          var isCustomer = m.id === 'customer';
          var marker = L.marker([m.latitude, m.longitude], {
            icon: makeIcon(m.color, isCustomer),
            zIndexOffset: isCustomer ? 1000 : 100
          });
          if (m.title) marker.bindPopup(String(m.title));
          marker.addTo(layerGroup);
        }
        if (showRoute && pts.length >= 2) {
          L.polyline(pts, { color: '#1565C0', weight: 4, dashArray: '6, 8', opacity: 0.85 }).addTo(layerGroup);
          try {
            map.fitBounds(pts, { padding: [36, 36], maxZoom: 16 });
          } catch (e) {}
        }
      }

      renderMarkers(cfg.markers, cfg.showRouteLine);

      // Đảm bảo Leaflet tính toán lại kích thước khung hình trên cả iOS & Android sau khi mount
      function refreshSize() {
        map.invalidateSize();
      }
      setTimeout(refreshSize, 60);
      setTimeout(refreshSize, 250);
      setTimeout(refreshSize, 600);
      window.addEventListener('resize', refreshSize);

      window.__fixgoUpdateMarkers = function(markers, showRoute) {
        map.invalidateSize();
        renderMarkers(markers, showRoute);
      };

      window.__fixgoFlyTo = function(lat, lng, zoom) {
        map.invalidateSize();
        if (typeof lat === 'number' && typeof lng === 'number' && !isNaN(lat) && !isNaN(lng)) {
          map.flyTo([lat, lng], zoom || map.getZoom(), { duration: 0.5 });
        }
      };
    })();
  </script>
</body>
</html>`;
}

/**
 * Bản đồ OpenStreetMap + Fallback Google Maps Tiles (Miễn phí 100%, không cần API Key).
 */
export const OsmMapView = forwardRef<OsmMapViewHandle, OsmMapViewProps>(function OsmMapView(
    {
        style,
        initialRegion,
        markers = [],
        showRouteLine = false,
        zoomEnabled = true,
        scrollEnabled = true,
    },
    ref,
) {
    const webRef = useRef<WebView | null>(null);
    const readyRef = useRef(false);
    const latestMarkersRef = useRef(markers);
    const latestRouteRef = useRef(showRouteLine);
    const pendingRegionRef = useRef<OsmRegion | null>(null);

    latestMarkersRef.current = markers;
    latestRouteRef.current = showRouteLine;

    // eslint-disable-next-line react-hooks/exhaustive-deps
    const html = useMemo(
        () => buildLeafletHtml(initialRegion, markers, showRouteLine, zoomEnabled, scrollEnabled),
        [],
    );

    const syncMapState = useCallback(() => {
        if (!readyRef.current || !webRef.current) return;
        const safePayload = JSON.stringify(latestMarkersRef.current);
        const jsMarkers = `if (window.__fixgoUpdateMarkers) { window.__fixgoUpdateMarkers(${safePayload}, ${Boolean(latestRouteRef.current)}); } true;`;
        webRef.current.injectJavaScript(jsMarkers);

        if (pendingRegionRef.current) {
            const r = pendingRegionRef.current;
            pendingRegionRef.current = null;
            const zoom = deltaToZoom(r.latitudeDelta);
            const jsFly = `if (window.__fixgoFlyTo) { window.__fixgoFlyTo(${Number(r.latitude)}, ${Number(r.longitude)}, ${zoom}); } true;`;
            webRef.current.injectJavaScript(jsFly);
        }
    }, []);

    useImperativeHandle(ref, () => ({
        animateToRegion: (region: OsmRegion) => {
            if (!readyRef.current || !webRef.current) {
                pendingRegionRef.current = region;
                return;
            }
            const zoom = deltaToZoom(region.latitudeDelta);
            const js = `if (window.__fixgoFlyTo) { window.__fixgoFlyTo(${Number(region.latitude)}, ${Number(region.longitude)}, ${zoom}); } true;`;
            webRef.current.injectJavaScript(js);
        },
    }));

    useEffect(() => {
        if (!readyRef.current || !webRef.current) return;
        const safePayload = JSON.stringify(markers);
        const js = `if (window.__fixgoUpdateMarkers) { window.__fixgoUpdateMarkers(${safePayload}, ${Boolean(showRouteLine)}); } true;`;
        webRef.current.injectJavaScript(js);
    }, [markers, showRouteLine]);

    useEffect(() => {
        if (!readyRef.current || !webRef.current) {
            pendingRegionRef.current = initialRegion;
            return;
        }
        const zoom = deltaToZoom(initialRegion.latitudeDelta);
        const js = `if (window.__fixgoFlyTo) { window.__fixgoFlyTo(${Number(initialRegion.latitude)}, ${Number(initialRegion.longitude)}, ${zoom}); } true;`;
        webRef.current.injectJavaScript(js);
    }, [initialRegion.latitude, initialRegion.longitude, initialRegion.latitudeDelta]);

    if (Platform.OS === 'web') {
        return (
            <View style={[styles.container, style]}>
                <iframe
                    title="FixGo OpenStreetMap"
                    srcDoc={html}
                    style={{ border: 0, width: '100%', height: '100%' }}
                />
            </View>
        );
    }

    return (
        <View style={[styles.container, style]}>
            <RefWebView
                ref={webRef}
                originWhitelist={['*']}
                // ĐIỂM CHỐNG BỊ CHẶN: Đặt baseUrl là trang chủ OSM
                source={{ html, baseUrl: 'https://www.openstreetmap.org' }}
                userAgent="FixGoApp/1.0 (contact@fixgo.com)"
                onLoadEnd={() => {
                    readyRef.current = true;
                    syncMapState();
                }}
                style={styles.webview}
                scrollEnabled={false}
                bounces={false}
                overScrollMode="never"
                javaScriptEnabled
                domStorageEnabled
                mixedContentMode="always"
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
            />
        </View>
    );
});

const styles = StyleSheet.create({
    container: {
        flex: 1,
        overflow: 'hidden',
        backgroundColor: '#E8F0EA',
    },
    webview: {
        flex: 1,
        backgroundColor: 'transparent',
    },
});