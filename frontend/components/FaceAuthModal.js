/**
 * FaceAuthModal.js — Camera-based face scanning for React Native / Expo
 *
 * Flow:
 *   register : mở camera → quét mặt → chụp → lưu vào AsyncStorage
 *   login    : mở camera → quét mặt → so sánh → đăng nhập
 *   payment  : như login, trả kết quả qua onSuccess/onCancel
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Constants from 'expo-constants';

/**
 * Khi chạy Expo Go trên điện thoại thật, "localhost" trỏ về chính điện thoại
 * chứ không phải máy tính. Dùng debuggerHost của Expo để lấy IP thật của laptop.
 */
function resolveApiUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;

  const host =
    Constants.expoGoConfig?.debuggerHost?.split(':')[0] ||
    Constants.manifest?.debuggerHost?.split(':')[0] ||
    null;

  if (host && host !== 'localhost' && host !== '127.0.0.1') {
    return `http://${host}:3000`;
  }

  return Platform.select({
    android: 'http://10.0.2.2:3000',
    ios:     'http://localhost:3000',
    default: 'http://localhost:3000',
  });
}

const API_URL = resolveApiUrl();
const SCREEN_WIDTH = Dimensions.get('window').width;
const IS_SMALL_PHONE = SCREEN_WIDTH <= 375;

// ─── hằng số ────────────────────────────────────────────────────────────────
const KEY_FACE_ENABLED = 'faceId_enabled';
const KEY_FACE_PHONE   = 'faceId_phone';
const KEY_FACE_DATA    = (phone) => `faceId_data_${phone}`;

const SCAN_DURATION_MS  = 2800; // thời gian "đang quét" trước khi chụp
const COMPARE_DELAY_MS  = 1200; // thời gian giả lập so sánh

// ─── biometricService (export để App.js dùng) ──────────────────────────────
export const biometricService = {
  async enable(phone) {
    await AsyncStorage.multiSet([
      [KEY_FACE_ENABLED, 'true'],
      [KEY_FACE_PHONE,   phone],
    ]);
  },
  async disable() {
    await AsyncStorage.multiRemove([KEY_FACE_ENABLED, KEY_FACE_PHONE]);
  },
  async getStatus() {
    const [[, enabled], [, phone]] = await AsyncStorage.multiGet([
      KEY_FACE_ENABLED, KEY_FACE_PHONE,
    ]);
    return { enabled: enabled === 'true', phone: phone || null };
  },
  /** Không cần hardware check vì dùng camera */
  async isAvailable() {
    return Platform.OS !== 'web';
  },
  async saveFaceData(phone, base64) {
    await AsyncStorage.setItem(KEY_FACE_DATA(phone), base64);
  },
  async loadFaceData(phone) {
    return AsyncStorage.getItem(KEY_FACE_DATA(phone));
  },
};

// ─── Đường scan animation ───────────────────────────────────────────────────
function ScanLine({ running }) {
  const y = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!running) { y.setValue(0); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(y, { toValue: 1, duration: 1400, useNativeDriver: true }),
        Animated.timing(y, { toValue: 0, duration: 1400, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [running, y]);

  return (
    <Animated.View
      style={[
        styles.scanLine,
        {
          transform: [{
            translateY: y.interpolate({
              inputRange: [0, 1],
              outputRange: [-(FRAME_HEIGHT / 2) + 18, (FRAME_HEIGHT / 2) - 18],
            }),
          }],
        },
      ]}
    />
  );
}

function PulseRing({ delay = 0 }) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(progress, { toValue: 1, duration: 2200, useNativeDriver: true }),
        Animated.timing(progress, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [delay, progress]);

  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.16] });
  const opacity = progress.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 0.45, 0] });

  return <Animated.View pointerEvents="none" style={[styles.pulseRing, { transform: [{ scale }], opacity }]} />;
}

// ─── Corner brackets của khung quét ─────────────────────────────────────────
function CornerBrackets({ color }) {
  const c = { borderColor: color };
  return (
    <>
      <View style={[styles.corner, styles.cornerTL, c]} />
      <View style={[styles.corner, styles.cornerTR, c]} />
      <View style={[styles.corner, styles.cornerBL, c]} />
      <View style={[styles.corner, styles.cornerBR, c]} />
    </>
  );
}

// ─── FaceAuthModal ───────────────────────────────────────────────────────────
/**
 * Props:
 *   visible   bool
 *   mode      'register' | 'login' | 'payment'
 *   account   { phone, name }
 *   onSuccess (phone) => void
 *   onCancel  () => void
 */
export default function FaceAuthModal({ visible, mode, account, onSuccess, onCancel }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [step, setStep]     = useState('idle');
  // idle | requesting | scanning | capturing | comparing | success | failed | no_data
  const [msg, setMsg]       = useState('');
  const successScale        = useRef(new Animated.Value(0)).current;
  const cameraRef           = useRef(null);
  const scanTimerRef        = useRef(null);

  // Reset khi mở/đóng
  useEffect(() => {
    if (!visible) {
      clearTimeout(scanTimerRef.current);
      setStep('idle');
      setMsg('');
      successScale.setValue(0);
      return;
    }
    // Bắt đầu flow khi modal mở
    startFlow();
  }, [visible]); // eslint-disable-line

  const startFlow = useCallback(async () => {
    if (Platform.OS === 'web') { setStep('web_unsupported'); return; }

    setStep('requesting');
    const { granted } = permission?.granted ? permission : await requestPermission();
    if (!granted) {
      setStep('failed');
      setMsg('Quyền truy cập camera bị từ chối.\nVào Cài đặt → Quyền ứng dụng → Camera để cấp quyền.');
      return;
    }

    // Nếu là login/payment: kiểm tra đã đăng ký chưa
    if (mode !== 'register') {
      const phone = account?.phone;
      const saved = phone ? await biometricService.loadFaceData(phone) : null;
      if (!saved) {
        setStep('no_data');
        setMsg('Bạn chưa đăng ký khuôn mặt.\nVào Cài đặt → Bật Face ID để đăng ký trước.');
        return;
      }
    }

    setStep('scanning');
    setMsg(
      mode === 'register'
        ? 'Đặt khuôn mặt vào khung hình'
        : 'Nhìn thẳng vào camera',
    );

    // Sau SCAN_DURATION_MS → tự chụp
    scanTimerRef.current = setTimeout(() => capture(), SCAN_DURATION_MS);
  }, [permission, mode, account]); // eslint-disable-line

  const capture = useCallback(async () => {
    if (!cameraRef.current) { setStep('failed'); setMsg('Camera chưa sẵn sàng, thử lại.'); return; }

    clearTimeout(scanTimerRef.current);
    setStep('capturing');
    setMsg('Đang chụp ảnh...');

    let photo;
    try {
      photo = await cameraRef.current.takePictureAsync({
        quality:       0.6,
        base64:        true,
        skipProcessing: true,
        shutterSound:  false,
      });
    } catch {
      setStep('failed');
      setMsg('Không thể chụp ảnh. Vui lòng thử lại.');
      return;
    }

    const base64 = photo.base64 || '';

    if (mode === 'register') {
      await biometricService.saveFaceData(account?.phone || '', base64);
      await biometricService.enable(account?.phone || '');
      showSuccess();
    } else {
      // So sánh qua backend (NCC pixel-level)
      setStep('comparing');
      setMsg('Đang xác minh khuôn mặt...');

      const saved = await biometricService.loadFaceData(account?.phone || '');
      if (!saved) {
        setStep('failed');
        setMsg('Không tìm thấy dữ liệu khuôn mặt đã đăng ký.');
        return;
      }

      let result;
      try {
        const res = await fetch(`${API_URL}/api/face/verify`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ stored: saved, captured: base64 }),
        });
        result = await res.json();
      } catch {
        setStep('failed');
        setMsg('Không kết nối được server.\nKiểm tra lại kết nối mạng.');
        return;
      }

      if (result.match) {
        showSuccess();
      } else {
        const pct = result.score != null
          ? ` (độ tương đồng: ${(result.score * 100).toFixed(0)}%)`
          : '';
        setStep('failed');
        setMsg(`Không nhận ra khuôn mặt${pct}.\nÁnh sáng tốt, nhìn thẳng camera và thử lại.`);
      }
    }
  }, [mode, account]); // eslint-disable-line

  const showSuccess = () => {
    setStep('success');
    setMsg(
      mode === 'register'
        ? 'Đã đăng ký khuôn mặt thành công!'
        : 'Xác minh thành công!',
    );
    Animated.spring(successScale, { toValue: 1, friction: 4, useNativeDriver: true }).start();
    setTimeout(() => onSuccess?.(account?.phone), 1100);
  };

  const retry = () => startFlow();

  // ── Render ──
  const isScanning  = step === 'scanning';
  const isCapturing = step === 'capturing' || step === 'comparing';
  const isSuccess   = step === 'success';
  const isFailed    = ['failed', 'no_data', 'web_unsupported'].includes(step);
  const showCamera  = ['scanning', 'capturing', 'comparing', 'success'].includes(step);

  const bracketColor = isSuccess ? '#16a34a' : isCapturing ? '#f59e0b' : '#fff';

  const modeLabel = { register: 'Đăng ký Face ID', login: 'Đăng nhập Face ID', payment: 'Xác nhận thanh toán' }[mode] || 'Face ID';

  return (
    <Modal visible={visible} transparent={false} animationType="slide" onRequestClose={onCancel}>
      <View style={styles.root}>

        {/* ── Camera / placeholder ── */}
        {showCamera && permission?.granted ? (
          <CameraView ref={cameraRef} style={styles.camera} facing="front" />
        ) : (
          <View style={styles.cameraBg} />
        )}

        {/* ── Dark overlay top (header) ── */}
        <View style={styles.topOverlay}>
          <Pressable style={styles.backBtn} onPress={onCancel}>
            <Text style={styles.backBtnText}>✕</Text>
          </Pressable>
          <Text style={styles.headerTitle}>{modeLabel}</Text>
          <View style={styles.backBtn} />
        </View>

        {/* ── Face frame ── */}
        {showCamera && (
          <View style={styles.frameWrap} pointerEvents="none">
            <PulseRing delay={0} />
            <PulseRing delay={900} />
            <View style={styles.frameOval}>
              <CornerBrackets color={bracketColor} />
              <ScanLine running={isScanning} />
              <View style={styles.faceCore}>
                <View style={styles.faceGlow} />
                <View style={styles.faceSilhouette}>
                  <View style={styles.faceEyesRow}>
                    <View style={styles.faceEye} />
                    <View style={styles.faceEye} />
                  </View>
                  <View style={styles.faceNose} />
                  <View style={styles.faceMouth} />
                </View>
              </View>
              {isSuccess && (
                <Animated.Text
                  style={[styles.successMark, { transform: [{ scale: successScale }] }]}
                >
                  ✓
                </Animated.Text>
              )}
            </View>
          </View>
        )}

        {/* ── Bottom overlay (trạng thái + nút) ── */}
        <View style={styles.bottomOverlay}>
          {!showCamera && !isFailed && <View style={styles.loadingIconWrap} />}

          {/* Trạng thái */}
          <Text
            style={[
              styles.statusText,
              isSuccess && styles.statusSuccess,
              isFailed  && styles.statusFailed,
            ]}
          >
            {step === 'idle'          ? 'Đang khởi động camera...' :
             step === 'requesting'    ? 'Đang yêu cầu quyền camera...' :
             step === 'web_unsupported' ? '⚠ Tính năng này chỉ khả dụng trên ứng dụng di động.' :
             msg}
          </Text>

          {/* Tiến trình */}
          {isCapturing && (
            <View style={styles.progressBar}>
              <Animated.View style={styles.progressFill} />
            </View>
          )}

          {/* Tên tài khoản */}
          {account?.name && !isFailed && !isSuccess && (
            <Text style={styles.accountChip}>
              👤 {account.name} · (+84) {account.phone}
            </Text>
          )}

          {isScanning && (
            <View style={styles.faceTipCard}>
              <Text style={styles.faceTipTitle}>Giữ khuôn mặt trong khung</Text>
              <Text style={styles.faceTipSub}>Di chuyển nhẹ cho đến khi viền sáng xanh và hệ thống tự xác minh.</Text>
            </View>
          )}

          {/* Nút hành động */}
          {isFailed && (
            <View style={styles.btnRow}>
              {step !== 'web_unsupported' && (
                <Pressable style={styles.retryBtn} onPress={retry}>
                  <Text style={styles.retryBtnText}>Thử lại</Text>
                </Pressable>
              )}
              <Pressable style={styles.cancelBtn} onPress={onCancel}>
                <Text style={styles.cancelBtnText}>Đóng</Text>
              </Pressable>
            </View>
          )}

          {isScanning && <Text style={styles.autoScanHint}>Đang quét tự động…</Text>}
        </View>

      </View>
    </Modal>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const FRAME_WIDTH = Math.min(Math.round(SCREEN_WIDTH * 0.68), 240);
const FRAME_HEIGHT = Math.round(FRAME_WIDTH * 1.33);
const FRAME_GLOW_SIZE = FRAME_WIDTH + 34;
const FACE_HEAD_WIDTH = Math.round(FRAME_WIDTH * 0.52);
const FACE_HEAD_HEIGHT = Math.round(FRAME_HEIGHT * 0.58);

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  camera: {
    ...StyleSheet.absoluteFillObject,
  },
  cameraBg: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0a0a1a',
  },

  // Header overlay
  topOverlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0,
    paddingTop: Platform.OS === 'ios' ? (IS_SMALL_PHONE ? 50 : 56) : 36,
    paddingBottom: 14,
    paddingHorizontal: IS_SMALL_PHONE ? 14 : 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  backBtn: {
    width: IS_SMALL_PHONE ? 34 : 38,
    height: IS_SMALL_PHONE ? 34 : 38,
    borderRadius: IS_SMALL_PHONE ? 17 : 19,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backBtnText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  headerTitle: {
    flex: 1,
    color: '#fff',
    fontSize: IS_SMALL_PHONE ? 15 : 17,
    fontWeight: '700',
    textAlign: 'center',
  },

  // Face frame
  frameWrap: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: FRAME_GLOW_SIZE,
    height: FRAME_HEIGHT + 34,
    borderRadius: FRAME_GLOW_SIZE / 2,
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.9)',
    shadowColor: '#38bdf8',
    shadowOpacity: 0.4,
    shadowRadius: 14,
  },
  frameOval: {
    width: FRAME_WIDTH,
    height: FRAME_HEIGHT,
    borderRadius: FRAME_WIDTH / 2,
    borderWidth: 2,
    borderColor: 'rgba(125,211,252,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    backgroundColor: 'rgba(15,23,42,0.08)',
    shadowColor: '#38bdf8',
    shadowOpacity: 0.18,
    shadowRadius: 18,
  },
  scanLine: {
    position: 'absolute',
    width: '100%',
    height: 2,
    backgroundColor: 'rgba(59,130,246,0.85)',
    shadowColor: '#3b82f6',
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  successMark: {
    fontSize: 80,
    color: '#16a34a',
    fontWeight: '800',
  },

  faceCore: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceGlow: {
    position: 'absolute',
    width: Math.round(FRAME_WIDTH * 0.62),
    height: Math.round(FRAME_WIDTH * 0.62),
    borderRadius: Math.round(FRAME_WIDTH * 0.31),
    backgroundColor: 'rgba(56,189,248,0.12)',
  },
  faceSilhouette: {
    width: FACE_HEAD_WIDTH,
    height: FACE_HEAD_HEIGHT,
    borderRadius: FACE_HEAD_WIDTH / 2,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.7)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceEyesRow: {
    flexDirection: 'row',
    gap: IS_SMALL_PHONE ? 18 : 24,
    marginBottom: IS_SMALL_PHONE ? 14 : 18,
  },
  faceEye: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#fff',
    opacity: 0.9,
  },
  faceNose: {
    width: 4,
    height: IS_SMALL_PHONE ? 22 : 26,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.8)',
    marginBottom: IS_SMALL_PHONE ? 10 : 14,
  },
  faceMouth: {
    width: IS_SMALL_PHONE ? 38 : 44,
    height: 10,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
    borderTopWidth: 0,
  },

  // Corners
  corner: {
    position: 'absolute',
    width: IS_SMALL_PHONE ? 18 : 22,
    height: IS_SMALL_PHONE ? 18 : 22,
    borderWidth: 3,
  },
  cornerTL: { top: 8,  left: 8,  borderRightWidth: 0, borderBottomWidth: 0 },
  cornerTR: { top: 8,  right: 8, borderLeftWidth:  0, borderBottomWidth: 0 },
  cornerBL: { bottom: 8, left: 8,  borderRightWidth: 0, borderTopWidth: 0 },
  cornerBR: { bottom: 8, right: 8, borderLeftWidth:  0, borderTopWidth: 0 },

  // Bottom overlay
  bottomOverlay: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    paddingBottom: Platform.OS === 'ios' ? (IS_SMALL_PHONE ? 34 : 40) : 28,
    paddingTop: IS_SMALL_PHONE ? 18 : 24,
    paddingHorizontal: IS_SMALL_PHONE ? 18 : 24,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
  },
  loadingIconWrap: {
    marginBottom: 12,
  },
  loadingIcon: { fontSize: IS_SMALL_PHONE ? 46 : 52, color: '#93c5fd' },

  statusText: {
    color: '#f3f4f6',
    fontSize: IS_SMALL_PHONE ? 14 : 15,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 8,
  },
  statusSuccess: { color: '#4ade80', fontWeight: '700', fontSize: 16 },
  statusFailed:  { color: '#fca5a5', fontWeight: '600' },

  progressBar: {
    height: 3,
    width: '70%',
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 2,
    overflow: 'hidden',
    marginVertical: 10,
  },
  progressFill: {
    height: '100%',
    width: '60%',
    backgroundColor: '#3b82f6',
    borderRadius: 2,
  },

  accountChip: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 13,
    marginTop: 4,
    marginBottom: 10,
  },

  faceTipCard: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: IS_SMALL_PHONE ? 12 : 14,
    marginBottom: 8,
  },
  faceTipTitle: { color: '#fff', fontSize: IS_SMALL_PHONE ? 14 : 15, fontWeight: '700', textAlign: 'center' },
  faceTipSub: { color: 'rgba(255,255,255,0.72)', fontSize: 12, textAlign: 'center', marginTop: 4, lineHeight: 18 },
  autoScanHint: {
    marginTop: 6,
    color: 'rgba(255,255,255,0.6)',
    fontSize: 12,
    fontWeight: '600',
  },

  btnRow: {
    width: '100%',
    gap: 10,
    marginTop: 8,
  },
  retryBtn: {
    backgroundColor: '#1d4ed8',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  retryBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  cancelBtn: {
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.3)',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  cancelBtnText: { color: 'rgba(255,255,255,0.7)', fontSize: 14, fontWeight: '600' },

  manualCaptureBtn: {
    marginTop: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: 50,
    paddingVertical: 10,
    paddingHorizontal: 28,
  },
  manualCaptureBtnText: { color: '#fff', fontSize: 14 },
});
