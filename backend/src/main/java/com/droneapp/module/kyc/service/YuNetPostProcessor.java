package com.droneapp.module.kyc.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * Decoder and Non-Maximum Suppression (NMS) for OpenCV Zoo YuNet ({@code face_detection_yunet_2023mar.onnx}).
 * Expects the 12 output heads across strides 8, 16, and 32:
 * {@code cls_{s}}, {@code obj_{s}}, {@code bbox_{s}}, {@code kps_{s}}.
 */
public final class YuNetPostProcessor {
    public static final int[] STRIDES = {8, 16, 32};

    private YuNetPostProcessor() { }

    public record FaceDetection(
            float x,
            float y,
            float width,
            float height,
            float score,
            double[][] landmarks
    ) {
        public float area() {
            return Math.max(0.0f, width) * Math.max(0.0f, height);
        }
    }

    public static List<FaceDetection> decode(
            Map<Integer, float[]> clsByStride,
            Map<Integer, float[]> objByStride,
            Map<Integer, float[]> bboxByStride,
            Map<Integer, float[]> kpsByStride,
            int padW,
            int padH,
            float scale,
            float scoreThreshold,
            float nmsThreshold) {
        return decode(clsByStride, objByStride, bboxByStride, kpsByStride,
                padW, padH, scale, Integer.MAX_VALUE, Integer.MAX_VALUE, scoreThreshold, nmsThreshold);
    }

    public static List<FaceDetection> decode(
            Map<Integer, float[]> clsByStride,
            Map<Integer, float[]> objByStride,
            Map<Integer, float[]> bboxByStride,
            Map<Integer, float[]> kpsByStride,
            int padW,
            int padH,
            float scale,
            int origW,
            int origH,
            float scoreThreshold,
            float nmsThreshold) {

        float safeScale = scale <= 0.0f ? 1.0f : scale;
        float maxW = origW > 0 ? origW : Float.MAX_VALUE;
        float maxH = origH > 0 ? origH : Float.MAX_VALUE;
        List<FaceDetection> candidates = new ArrayList<>();

        for (int stride : STRIDES) {
            float[] cls = clsByStride.get(stride);
            float[] obj = objByStride.get(stride);
            float[] bbox = bboxByStride.get(stride);
            float[] kps = kpsByStride.get(stride);
            if (cls == null || obj == null || bbox == null || kps == null) {
                continue;
            }
            int cols = padW / stride;
            int rows = padH / stride;
            int total = rows * cols;
            if (cls.length < total || obj.length < total || bbox.length < total * 4 || kps.length < total * 10) {
                throw new IllegalStateException("Unexpected YuNet output tensor length for stride " + stride);
            }

            for (int r = 0; r < rows; r++) {
                for (int c = 0; c < cols; c++) {
                    int idx = r * cols + c;
                    float clsScore = clamp01(cls[idx]);
                    float objScore = clamp01(obj[idx]);
                    float score = (float) Math.sqrt(clsScore * objScore);
                    if (score < scoreThreshold) {
                        continue;
                    }

                    int bOff = idx * 4;
                    float cx = (c + bbox[bOff]) * stride;
                    float cy = (r + bbox[bOff + 1]) * stride;
                    float w = (float) (Math.exp(Math.min(bbox[bOff + 2], 10.0f)) * stride);
                    float h = (float) (Math.exp(Math.min(bbox[bOff + 3], 10.0f)) * stride);

                    float x1 = clampRange((cx - w * 0.5f) / safeScale, 0.0f, maxW);
                    float y1 = clampRange((cy - h * 0.5f) / safeScale, 0.0f, maxH);
                    float x2 = clampRange((cx + w * 0.5f) / safeScale, 0.0f, maxW);
                    float y2 = clampRange((cy + h * 0.5f) / safeScale, 0.0f, maxH);
                    float bw = Math.max(0.0f, x2 - x1);
                    float bh = Math.max(0.0f, y2 - y1);

                    int kOff = idx * 10;
                    double[][] landmarks = new double[5][2];
                    for (int k = 0; k < 5; k++) {
                        double lx = ((c + kps[kOff + 2 * k]) * stride) / safeScale;
                        double ly = ((r + kps[kOff + 2 * k + 1]) * stride) / safeScale;
                        landmarks[k][0] = Math.max(0.0, Math.min(maxW, lx));
                        landmarks[k][1] = Math.max(0.0, Math.min(maxH, ly));
                    }

                    candidates.add(new FaceDetection(x1, y1, bw, bh, score, landmarks));
                }
            }
        }

        return applyNms(candidates, nmsThreshold);
    }

    private static float clampRange(float v, float min, float max) {
        if (!Float.isFinite(v)) {
            return min;
        }
        return Math.max(min, Math.min(max, v));
    }

    static List<FaceDetection> applyNms(List<FaceDetection> candidates, float nmsThreshold) {
        if (candidates.size() <= 1) {
            return candidates;
        }
        List<FaceDetection> sorted = new ArrayList<>(candidates);
        sorted.sort(Comparator.comparingDouble(FaceDetection::score).reversed());

        List<FaceDetection> kept = new ArrayList<>();
        boolean[] suppressed = new boolean[sorted.size()];
        for (int i = 0; i < sorted.size(); i++) {
            if (suppressed[i]) {
                continue;
            }
            FaceDetection a = sorted.get(i);
            kept.add(a);
            for (int j = i + 1; j < sorted.size(); j++) {
                if (suppressed[j]) {
                    continue;
                }
                if (iou(a, sorted.get(j)) > nmsThreshold) {
                    suppressed[j] = true;
                }
            }
        }
        return kept;
    }

    static float iou(FaceDetection a, FaceDetection b) {
        float x1 = Math.max(a.x, b.x);
        float y1 = Math.max(a.y, b.y);
        float x2 = Math.min(a.x + a.width, b.x + b.width);
        float y2 = Math.min(a.y + a.height, b.y + b.height);
        float interW = Math.max(0.0f, x2 - x1);
        float interH = Math.max(0.0f, y2 - y1);
        float inter = interW * interH;
        float union = a.area() + b.area() - inter;
        return union <= 0.0f ? 0.0f : inter / union;
    }

    private static float clamp01(float v) {
        if (!Float.isFinite(v)) {
            return 0.0f;
        }
        return Math.max(0.0f, Math.min(1.0f, v));
    }
}
