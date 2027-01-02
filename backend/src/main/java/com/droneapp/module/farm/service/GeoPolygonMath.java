package com.droneapp.module.farm.service;

import com.droneapp.shared.exception.ApiException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Công cụ hình học WGS84 cho đa giác ranh vườn và vùng cấm bay:
 * - Parse & chuẩn hóa GeoJSON Polygon RFC 7946
 * - Tính diện tích (ha), chu vi (m) và tâm đa giác
 * - Kiểm tra tọa độ ảnh GPS nằm trong ranh (sai số đệm GPS 15m sát bờ)
 * - Kiểm tra giao cắt giữa đa giác vườn và vùng cấm bay (NoFlyZone)
 */
public final class GeoPolygonMath {
    private static final double EARTH_RADIUS_M = 6378137.0;
    private static final double GPS_BORDER_TOLERANCE_M = 15.0;

    private GeoPolygonMath() { }

    public record Point(double lat, double lng) { }

    public record PolygonMetrics(
            String normalizedGeoJson,
            List<Point> vertices,
            BigDecimal areaHa,
            int perimeterM,
            double centroidLat,
            double centroidLng
    ) { }

    public static PolygonMetrics parseAndMeasure(ObjectMapper json, String rawGeoJson) {
        List<Point> vertices = parsePolygonVertices(json, rawGeoJson);
        double areaM2 = computeAreaM2(vertices);
        if (areaM2 <= 1.0) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_GARDEN_POLYGON",
                    "Đa giác ranh vườn không hợp lệ hoặc có diện tích bằng 0."
            );
        }
        BigDecimal areaHa = BigDecimal.valueOf(areaM2 / 10_000.0).setScale(4, RoundingMode.HALF_UP);
        int perimeterM = (int) Math.round(computePerimeterM(vertices));
        double sumLat = 0;
        double sumLng = 0;
        for (Point p : vertices) {
            sumLat += p.lat();
            sumLng += p.lng();
        }
        double centroidLat = round6(sumLat / vertices.size());
        double centroidLng = round6(sumLng / vertices.size());
        String normalized = toGeoJson(vertices);
        return new PolygonMetrics(normalized, vertices, areaHa, perimeterM, centroidLat, centroidLng);
    }

    public static List<Point> parsePolygonVertices(ObjectMapper json, String rawGeoJson) {
        if (rawGeoJson == null || rawGeoJson.isBlank()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_GARDEN_POLYGON",
                    "Vui lòng vẽ đa giác ranh giới GeoJSON (Polygon)."
            );
        }
        try {
            JsonNode root = json.readTree(rawGeoJson);
            String type = root.path("type").asText("");
            if (!"POLYGON".equals(type.toUpperCase(Locale.ROOT))) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "INVALID_GARDEN_POLYGON",
                        "Đa giác GeoJSON phải có kiểu Polygon."
                );
            }
            JsonNode rings = root.path("coordinates");
            if (!rings.isArray() || rings.isEmpty() || !rings.get(0).isArray()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "INVALID_GARDEN_POLYGON",
                        "Đa giác GeoJSON thiếu danh sách tọa độ coordinates."
                );
            }
            JsonNode outerRing = rings.get(0);
            List<Point> points = new ArrayList<>();
            for (JsonNode coord : outerRing) {
                if (!coord.isArray() || coord.size() < 2
                        || !coord.get(0).isNumber() || !coord.get(1).isNumber()) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "INVALID_GARDEN_POLYGON",
                            "Tọa độ đỉnh đa giác GeoJSON không hợp lệ."
                    );
                }
                double lng = coord.get(0).asDouble();
                double lat = coord.get(1).asDouble();
                if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "INVALID_GARDEN_POLYGON",
                            "Tọa độ vĩ độ/kinh độ nằm ngoài phạm vi hợp lệ."
                    );
                }
                points.add(new Point(round6(lat), round6(lng)));
            }
            // Loại bỏ điểm đóng trùng lặp ở cuối nếu đã khép vòng
            if (points.size() > 1 && samePoint(points.get(0), points.get(points.size() - 1))) {
                points.remove(points.size() - 1);
            }
            if (points.size() < 3) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "INVALID_GARDEN_POLYGON",
                        "Đa giác ranh giới cần tối thiểu 3 đỉnh phân biệt."
                );
            }
            return points;
        } catch (JsonProcessingException ex) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_GARDEN_POLYGON",
                    "Định dạng JSON của ranh giới vườn không hợp lệ."
            );
        }
    }

    public static boolean isPointInsideOrNearPolygon(double lat, double lng, List<Point> polygon) {
        if (polygon == null || polygon.size() < 3) {
            return false;
        }
        if (rayCastInside(lat, lng, polygon)) {
            return true;
        }
        Point pt = new Point(lat, lng);
        for (int i = 0; i < polygon.size(); i++) {
            Point a = polygon.get(i);
            Point b = polygon.get((i + 1) % polygon.size());
            if (distancePointToSegmentMeters(pt, a, b) <= GPS_BORDER_TOLERANCE_M) {
                return true;
            }
        }
        return false;
    }

    public static boolean polygonsIntersect(List<Point> polyA, List<Point> polyB) {
        if (polyA.size() < 3 || polyB.size() < 3) {
            return false;
        }
        for (Point p : polyA) {
            if (rayCastInside(p.lat(), p.lng(), polyB)) {
                return true;
            }
        }
        for (Point p : polyB) {
            if (rayCastInside(p.lat(), p.lng(), polyA)) {
                return true;
            }
        }
        for (int i = 0; i < polyA.size(); i++) {
            Point a1 = polyA.get(i);
            Point a2 = polyA.get((i + 1) % polyA.size());
            for (int j = 0; j < polyB.size(); j++) {
                Point b1 = polyB.get(j);
                Point b2 = polyB.get((j + 1) % polyB.size());
                if (segmentsIntersect(a1, a2, b1, b2)) {
                    return true;
                }
            }
        }
        return false;
    }

    /** Ranh tự cắt chéo (hình số 8) không có diện tích đúng và bị ràng buộc ST_IsValid của bảng fields từ chối. */
    public static boolean isSelfIntersecting(List<Point> polygon) {
        List<Point> ring = new ArrayList<>();
        for (Point p : polygon) {
            if (ring.isEmpty() || !samePoint(ring.get(ring.size() - 1), p)) {
                ring.add(p);
            }
        }
        int n = ring.size();
        for (int i = 0; i < n; i++) {
            for (int j = i + 2; j < n; j++) {
                if (i == 0 && j == n - 1) {
                    continue;
                }
                if (segmentsIntersect(ring.get(i), ring.get(i + 1), ring.get(j), ring.get((j + 1) % n))) {
                    return true;
                }
            }
        }
        return false;
    }

    private static boolean rayCastInside(double lat, double lng, List<Point> polygon) {
        boolean inside = false;
        int n = polygon.size();
        for (int i = 0, j = n - 1; i < n; j = i++) {
            double xi = polygon.get(i).lng();
            double yi = polygon.get(i).lat();
            double xj = polygon.get(j).lng();
            double yj = polygon.get(j).lat();
            boolean intersect = ((yi > lat) != (yj > lat))
                    && (lng < (xj - xi) * (lat - yi) / ((yj - yi) == 0 ? 1e-12 : (yj - yi)) + xi);
            if (intersect) {
                inside = !inside;
            }
        }
        return inside;
    }

    private static boolean segmentsIntersect(Point p1, Point p2, Point p3, Point p4) {
        int d1 = orientation(p3, p4, p1);
        int d2 = orientation(p3, p4, p2);
        int d3 = orientation(p1, p2, p3);
        int d4 = orientation(p1, p2, p4);
        if (d1 != d2 && d3 != d4) {
            return true;
        }
        return (d1 == 0 && onSegment(p3, p4, p1))
                || (d2 == 0 && onSegment(p3, p4, p2))
                || (d3 == 0 && onSegment(p1, p2, p3))
                || (d4 == 0 && onSegment(p1, p2, p4));
    }

    private static int orientation(Point a, Point b, Point c) {
        double val = (b.lng() - a.lng()) * (c.lat() - a.lat()) - (b.lat() - a.lat()) * (c.lng() - a.lng());
        if (Math.abs(val) < 1e-12) return 0;
        return val > 0 ? 1 : 2;
    }

    private static boolean onSegment(Point a, Point b, Point p) {
        return p.lng() <= Math.max(a.lng(), b.lng()) + 1e-12
                && p.lng() >= Math.min(a.lng(), b.lng()) - 1e-12
                && p.lat() <= Math.max(a.lat(), b.lat()) + 1e-12
                && p.lat() >= Math.min(a.lat(), b.lat()) - 1e-12;
    }

    private static double computeAreaM2(List<Point> vertices) {
        double total = 0;
        int n = vertices.size();
        for (int i = 0; i < n; i++) {
            Point p1 = vertices.get(i);
            Point p2 = vertices.get((i + 1) % n);
            total += Math.toRadians(p2.lng() - p1.lng())
                    * (2.0 + Math.sin(Math.toRadians(p1.lat())) + Math.sin(Math.toRadians(p2.lat())));
        }
        return Math.abs(total * EARTH_RADIUS_M * EARTH_RADIUS_M / 2.0);
    }

    private static double computePerimeterM(List<Point> vertices) {
        double sum = 0;
        int n = vertices.size();
        for (int i = 0; i < n; i++) {
            sum += distanceMeters(vertices.get(i), vertices.get((i + 1) % n));
        }
        return sum;
    }

    public static double distanceKm(double lat1, double lng1, double lat2, double lng2) {
        return distanceMeters(new Point(lat1, lng1), new Point(lat2, lng2)) / 1000.0;
    }

    private static double distanceMeters(Point a, Point b) {
        double dLat = Math.toRadians(b.lat() - a.lat());
        double dLng = Math.toRadians(b.lng() - a.lng());
        double sinLat = Math.sin(dLat / 2.0);
        double sinLng = Math.sin(dLng / 2.0);
        double h = sinLat * sinLat
                + Math.cos(Math.toRadians(a.lat())) * Math.cos(Math.toRadians(b.lat())) * sinLng * sinLng;
        return 2.0 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1.0 - h));
    }

    private static double distancePointToSegmentMeters(Point p, Point a, Point b) {
        double cosLat = Math.max(0.01, Math.cos(Math.toRadians(p.lat())));
        double px = p.lng() * cosLat;
        double py = p.lat();
        double ax = a.lng() * cosLat;
        double ay = a.lat();
        double bx = b.lng() * cosLat;
        double by = b.lat();
        double dx = bx - ax;
        double dy = by - ay;
        double lenSq = dx * dx + dy * dy;
        if (lenSq == 0) {
            return distanceMeters(p, a);
        }
        double t = Math.max(0.0, Math.min(1.0, ((px - ax) * dx + (py - ay) * dy) / lenSq));
        Point closest = new Point(ay + t * dy, (ax + t * dx) / cosLat);
        return distanceMeters(p, closest);
    }

    private static String toGeoJson(List<Point> vertices) {
        StringBuilder sb = new StringBuilder(vertices.size() * 28 + 48);
        sb.append("{\"type\":\"Polygon\",\"coordinates\":[[");
        for (int i = 0; i < vertices.size(); i++) {
            if (i > 0) sb.append(',');
            Point p = vertices.get(i);
            sb.append('[').append(String.format(Locale.US, "%.6f,%.6f", p.lng(), p.lat())).append(']');
        }
        Point first = vertices.get(0);
        sb.append(",[").append(String.format(Locale.US, "%.6f,%.6f", first.lng(), first.lat())).append("]]]}");
        return sb.toString();
    }

    private static boolean samePoint(Point a, Point b) {
        return Math.abs(a.lat() - b.lat()) < 1e-6 && Math.abs(a.lng() - b.lng()) < 1e-6;
    }

    private static double round6(double val) {
        return Math.round(val * 1_000_000.0) / 1_000_000.0;
    }
}
