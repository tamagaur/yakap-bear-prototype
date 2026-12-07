import { router } from 'expo-router';

import { AppText } from '@/components/ui/AppText';
import { IconBadge, Notice } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { colors } from '@/constants/theme';

/** The Yakap server has no password-reset endpoint yet, so this screen explains what to do instead. */
export default function ForgotPasswordScreen() {
  return (
    <Screen header={<ScreenHeader />}>
      <IconBadge icon="key" />
      <AppText variant="h1">Forgot your password?</AppText>
      <AppText color={colors.textMuted}>
        Resetting a password from the app isn't available yet. Please ask your Yakap Bear team or clinic to reset it for you.
      </AppText>
      <Notice
        icon="info"
        tone="honey"
        message="For security, nobody from Yakap Bear will ever ask for your password by text or phone call."
      />
      <Button label="Back to sign in" onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))} />
    </Screen>
  );
}
