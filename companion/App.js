import { useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, Vibration, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { pairFromFields, pairFromLaunch, pairFromQR, PLAYERS } from './pairing';
import { useCompanion } from './useCompanion';
import { playWarningPattern, warningPattern } from './vibration-pattern';

const color = { background: '#0d1219', panel: '#191f2a', line: '#374459', text: '#eff3fa', muted: '#b2bdcc', amber: '#ffd073' };

const vibrationModes = [
  { id: 'system', label: 'Kräftig' },
  { id: 'impact', label: 'Kurze Impulse' },
];

async function pulse(mode, level) {
  if (mode === 'system') {
    Vibration.vibrate();
    return;
  }
  await Haptics.impactAsync(level === 2 ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium);
}

function KeepScreenOn() {
  useKeepAwake('nachtwache-haptik');
  return null;
}

function Action({ children, onPress, secondary = false, ...props }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, secondary && styles.secondary, pressed && styles.pressed]}
      {...props}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{children}</Text>
    </Pressable>
  );
}

export default function App() {
  return <SafeAreaProvider><Companion /></SafeAreaProvider>;
}

function Companion() {
  const [pairing, setPairing] = useState(() => pairFromLaunch(Constants.expoConfig?.extra?.hapticPair));
  const [player, setPlayer] = useState(pairing?.player ?? 0);
  const [code, setCode] = useState(pairing?.code ?? '');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const [scanning, setScanning] = useState(false);
  const [mode, setMode] = useState('system');
  const [test, setTest] = useState(null);
  const [permission, requestPermission] = useCameraPermissions();
  const scanLocked = useRef(false);
  const signal = useCompanion(pairing, active);

  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      setActive(state === 'active');
      if (state !== 'active') setTest(null);
    });
    return () => listener.remove();
  }, []);

  const liveLevel = active && !scanning && !test && signal.phase === 'playing' ? signal.level : 0;
  useEffect(() => {
    if (!liveLevel) return;
    return playWarningPattern(warningPattern(mode, liveLevel), () => pulse(mode, liveLevel).catch(() => {}));
  }, [liveLevel, mode]);

  useEffect(() => {
    if (!active || scanning || !test) return;
    const play = () => pulse(mode, test.level).catch(() => {
      setError('Das iPhone konnte die Vibration nicht starten.');
      setTest(null);
    });
    return playWarningPattern(warningPattern(mode, test.level), play, () => setTest(null));
  }, [active, mode, scanning, test]);

  async function beginScan() {
    setError('');
    setTest(null);
    try {
      const current = permission?.granted ? permission : await requestPermission();
      if (!current.granted) {
        setError('Für den QR-Scan braucht die App Kamerazugriff. Du kannst die Codes auch eintippen.');
        return;
      }
      scanLocked.current = false;
      setScanning(true);
    } catch {
      setError('Die Kamera ist gerade nicht verfügbar. Verwende Raumcode und Koppelcode.');
    }
  }

  function scan({ data }) {
    if (scanLocked.current) return;
    scanLocked.current = true;
    setScanning(false);
    try {
      const next = pairFromQR(data);
      setPlayer(next.player);
      setCode(next.code);
      setPin(next.pin);
      setPairing(next);
      setError('');
    } catch (problem) {
      setError(problem instanceof TypeError ? 'Dieser QR-Code gehört nicht zur Haptik-App.' : problem.message);
    }
  }

  function manualPair() {
    try {
      setPairing(pairFromFields({ code, pin, player }));
      setError('');
    } catch (problem) {
      setError(problem.message);
    }
  }

  function testPulse(level) {
    setError('');
    setTest({ level });
  }

  const selected = PLAYERS[pairing?.player ?? player];
  const phaseLabel = { lobby: 'Warte auf den Rundenstart', paused: 'Die Runde ist pausiert',
    finished: 'Die Runde ist beendet', playing: signal.level === 2 ? 'GEIST SEHR NAH' : signal.level === 1 ? 'GEIST NAH' : 'Runde läuft' };
  const errorText = error || signal.text;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      {signal.status === 'connected' && active && <KeepScreenOn />}
      {scanning ? (
        <View style={styles.scan}>
          <CameraView style={styles.scan} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={scan}
            onMountError={() => {
              setScanning(false);
              setError('Die Kamera ist gerade nicht verfügbar. Verwende Raumcode und Koppelcode.');
            }} />
          <View style={styles.scanControls}>
            <Text style={styles.scanText}>Scanne den QR-Code unter „Vibration koppeln“.</Text>
            <Action onPress={() => setScanning(false)} secondary>Schließen</Action>
          </View>
        </View>
      ) : (
        <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.screen}>
            <Text style={styles.title} accessibilityRole="header">Nachtwache Haptik</Text>
            {errorText ? <Text style={styles.error} accessibilityRole="alert">{errorText}</Text> : null}
            {pairing ? (
              <View style={[styles.signal, { borderColor: selected.color }, signal.level > 0 && { backgroundColor: selected.color }]}>
                <Text style={[styles.name, { color: signal.level > 0 ? color.background : selected.color }]}>{selected.name}</Text>
                <Text style={[styles.copy, signal.level > 0 && { color: color.background }]}>
                  {signal.status === 'connected' ? phaseLabel[signal.phase]
                    : signal.status === 'reconnecting' ? 'Verbinde erneut …'
                    : signal.status === 'error' ? 'Kopplung prüfen' : 'Verbinde …'}
                </Text>
              </View>
            ) : (
              <>
                <Text style={styles.copy}>Öffne am iPad „Vibration koppeln“ und wähle deine Spielerfarbe.</Text>
                <Action onPress={beginScan}>QR-Code scannen</Action>
                <View style={styles.form}>
                  <Text style={styles.label}>Spielerfarbe</Text>
                  <View style={styles.colors}>
                    {PLAYERS.map(({ name, color: tint }, index) => (
                      <Pressable
                        key={name}
                        accessibilityRole="button"
                        accessibilityState={{ selected: player === index }}
                        onPress={() => setPlayer(index)}
                        style={[styles.color, { borderColor: tint }, player === index && { backgroundColor: tint }]}
                      >
                        <Text style={{ color: player === index ? color.background : tint, fontWeight: '700' }}>{name}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.label}>Raumcode</Text>
                  <TextInput value={code} onChangeText={setCode} style={styles.input} autoCapitalize="characters"
                    autoCorrect={false} maxLength={5} accessibilityLabel="Raumcode" />
                  <Text style={styles.label}>Koppelcode</Text>
                  <TextInput value={pin} onChangeText={setPin} style={styles.input} autoCapitalize="characters"
                    autoCorrect={false} maxLength={6} accessibilityLabel="Koppelcode" />
                  <Action onPress={manualPair} secondary>Koppeln</Action>
                </View>
              </>
            )}
            <View style={styles.tests}>
              <Text style={styles.label}>Vibration</Text>
              <View style={styles.modeButtons}>
                {vibrationModes.map(option => (
                  <Pressable key={option.id} accessibilityRole="button"
                    accessibilityState={{ selected: option.id === mode }}
                    onPress={() => { setTest(null); setMode(option.id); }}
                    style={[styles.modeButton, option.id === mode && styles.modeSelected]}>
                    <Text style={[styles.modeLabel, option.id === mode && styles.modeSelectedLabel]}>{option.label}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.testButtons}>
                <Action onPress={() => testPulse(1)} secondary>Warnung</Action>
                <Action onPress={() => testPulse(2)} secondary>Alarm</Action>
              </View>
            </View>
            {pairing && <Action onPress={() => { setPairing(null); setError(''); }} secondary>Trennen</Action>}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.background },
  screen: { padding: 22, gap: 16, alignSelf: 'center', width: '100%', maxWidth: 482 },
  title: { color: color.text, fontSize: 33, lineHeight: 38, fontWeight: '900' },
  copy: { color: color.muted, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  label: { color: color.text, fontSize: 14, fontWeight: '700' },
  button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 13,
    borderRadius: 10, backgroundColor: color.amber },
  buttonText: { color: color.background, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  secondary: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  secondaryText: { color: color.text },
  pressed: { opacity: .73 },
  form: { gap: 8, padding: 15, borderRadius: 12, borderWidth: 1, borderColor: color.line },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  color: { borderWidth: 1, borderRadius: 8, minHeight: 44, minWidth: 58, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: color.line, color: color.text,
    fontSize: 19, paddingHorizontal: 11 },
  tests: { gap: 9 },
  modeButtons: { flexDirection: 'row', gap: 8 },
  modeButton: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: color.line, borderRadius: 9, backgroundColor: color.panel },
  modeSelected: { backgroundColor: color.amber, borderColor: color.amber },
  modeLabel: { color: color.text, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  modeSelectedLabel: { color: color.background },
  testButtons: { flexDirection: 'row', gap: 8 },
  signal: { minHeight: 174, borderWidth: 2, borderRadius: 16, backgroundColor: color.panel,
    justifyContent: 'center', alignItems: 'center', padding: 15, gap: 6 },
  name: { fontSize: 44, fontWeight: '900' },
  scan: { flex: 1, backgroundColor: color.background },
  scanControls: { padding: 18, gap: 12, backgroundColor: color.background },
  scanText: { color: color.text, fontWeight: '700' },
  error: { color: '#ffb8a8', fontWeight: '700', lineHeight: 20 },
});
