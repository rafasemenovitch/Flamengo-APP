import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Monogram, useTheme } from '@/design-system';
import { useAppState } from '@/state/AppStateProvider';

const HEADER_HEIGHT = 52;
/** Monograma CRF no centro: um pouco maior que o ícone de configurações (24). */
const MARK_WIDTH = 34;

/**
 * Cabeçalho FIXO das abas principais: o monograma CRF vermelho no centro e as configurações
 * (ponto vermelho quando há novidade) à direita. Um espaço do mesmo tamanho à esquerda mantém
 * o monograma no centro da tela.
 */
export function AppHeader() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { unreadNotifications } = useAppState();

  return (
    <View
      style={{
        paddingTop: insets.top,
        backgroundColor: colors.bgCanvas,
        borderBottomWidth: 1,
        borderColor: colors.lineHairline,
      }}
    >
      <View
        style={{
          height: HEADER_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 8,
        }}
      >
        <View style={{ width: 44 }} />
        <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityRole="header" accessibilityLabel="Flamengo">
          <Monogram color="red" width={MARK_WIDTH} />
        </View>
        <Pressable
          onPress={() => navigation.navigate('Settings')}
          accessibilityRole="button"
          accessibilityLabel={
            unreadNotifications ? `Configurações. ${unreadNotifications} notificações novas` : 'Configurações'
          }
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Ionicons name="settings-outline" size={24} color={colors.inkPrimary} />
          {unreadNotifications > 0 && (
            <View
              style={{
                position: 'absolute',
                top: 10,
                right: 11,
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: colors.accent,
              }}
            />
          )}
        </Pressable>
      </View>
    </View>
  );
}
