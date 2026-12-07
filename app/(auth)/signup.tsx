import { router } from 'expo-router';
import { useState } from 'react';

import { AppText } from '@/components/ui/AppText';
import { BackendNotice } from '@/components/ui/BackendNotice';
import { Notice } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { DemoEntrySheet } from '@/components/ui/DemoEntrySheet';
import { TextField } from '@/components/ui/Fields';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { colors } from '@/constants/theme';
import { ApiError, errorMessage } from '@/lib/api/client';
import { useSessionStore } from '@/stores/sessionStore';
import { isValidEmail, validatePassword } from '@/utils/validation';

type Errors = { name?: string; email?: string; password?: string; form?: string };

export default function SignUpScreen() {
  const signUp = useSessionStore((state) => state.signUp);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);

  const clear = (field: keyof Errors) => setErrors((current) => ({ ...current, [field]: undefined, form: undefined }));

  const submit = async () => {
    const nextErrors: Errors = {
      name: name.trim().length >= 2 ? undefined : 'Please enter your name.',
      email: isValidEmail(email) ? undefined : 'Please enter a valid email address.',
      password: validatePassword(password),
    };
    setErrors(nextErrors);
    if (nextErrors.name || nextErrors.email || nextErrors.password) return;

    setBusy(true);
    try {
      await signUp(name, email, password);
      router.replace('/onboarding');
    } catch (error) {
      if (error instanceof ApiError && error.details) {
        setErrors({
          name: error.fieldError('name'),
          email: error.fieldError('email'),
          password: error.fieldError('password'),
          form: error.fieldError('name') || error.fieldError('email') || error.fieldError('password') ? undefined : error.message,
        });
      } else {
        setErrors({ form: errorMessage(error) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<ScreenHeader />}>
      <AppText variant="h1">Create your account</AppText>
      <AppText color={colors.textMuted}>Your family's care plan, shared with the bear and your clinic.</AppText>

      <BackendNotice />
      {errors.form ? <Notice icon="alert-circle" tone="coral" message={errors.form} /> : null}

      <TextField
        label="Your name"
        value={name}
        onChangeText={(value) => {
          setName(value);
          clear('name');
        }}
        error={errors.name}
        autoComplete="name"
        autoCapitalize="words"
        placeholder="Ana Santos"
        maxLength={80}
      />
      <TextField
        label="Email address"
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          clear('email');
        }}
        error={errors.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        placeholder="you@example.com"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          clear('password');
        }}
        error={errors.password}
        hint="Use at least 8 characters."
        secure
        autoComplete="new-password"
        placeholder="Create a password"
      />
      <Button label="Create account" onPress={() => void submit()} loading={busy} />
      <Button label="Try the offline demo" variant="secondary" onPress={() => setDemoOpen(true)} />
      <DemoEntrySheet visible={demoOpen} onClose={() => setDemoOpen(false)} />
    </Screen>
  );
}
