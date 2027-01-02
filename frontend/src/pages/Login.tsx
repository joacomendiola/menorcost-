import {
  Button,
  Checkbox,
  PasswordInput,
  Stack,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../auth/contexto';
import { AccesoShell } from '../components/AccesoShell';
import { rutaInicio } from '../auth/rutaInicio';

export function Login() {
  const { iniciarSesion } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recordarme, setRecordarme] = useState(true);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');

    if (!email.includes('@') || password.length === 0) {
      setError('Correo electrónico o contraseña incorrectos');
      return;
    }

    setEnviando(true);
    try {
      const usuario = await iniciarSesion(email.trim(), password);
      notifications.show({ message: '¡Bienvenido de nuevo!' });
      navigate(rutaInicio(usuario.rol, usuario.estado), { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'CUENTA_PENDIENTE_VERIFICACION') {
          notifications.show({ message: err.message });
          navigate('/verificar-correo', { state: { email: email.trim() } });
          return;
        }
        setError(err.message);
      } else {
        setError('Ocurrió un error inesperado. Intentá de nuevo.');
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <AccesoShell>
      <h1 className="acceso-title">Ingresá a Menorcost</h1>
      <p className="acceso-subtitle">
        Entrá con tu email para comprar y vender alimentos próximos a vencer.
      </p>

      <form onSubmit={onSubmit} className="acceso-form">
          <Stack gap={14}>
            <Button
              variant="default"
              fullWidth
              disabled
              className="acceso-google"
              title="Disponible próximamente"
            >
              <span style={{ fontWeight: 800, marginRight: 8 }}>G</span>
              Continuar con Google
            </Button>

            <div className="divider-text">— o ingresá con tu cuenta —</div>

            <TextInput
              label="Email"
              placeholder="ejemplo@correo.com"
              aria-label="Correo electrónico"
              autoComplete="email"
              leftSection={
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="1.7" />
                  <path d="m4 7 8 6 8-6" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                </svg>
              }
              leftSectionWidth={40}
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
            />

            <PasswordInput
              label="Contraseña"
              placeholder="••••••••"
              aria-label="Contraseña"
              autoComplete="current-password"
              leftSection={
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="5" y="10" width="14" height="11" rx="2" stroke="currentColor" strokeWidth="1.7" />
                  <path d="M8 10V7a4 4 0 1 1 8 0v3" stroke="currentColor" strokeWidth="1.7" />
                </svg>
              }
              leftSectionWidth={40}
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
            />

            {error && (
              <p className="acceso-error" role="alert">
                {error}
              </p>
            )}

            <div className="acceso-form__options">
              <Checkbox
                label="Recordarme"
                size="xs"
                checked={recordarme}
                onChange={(event) => setRecordarme(event.currentTarget.checked)}
              />
              <Link to="/recuperar" style={{ fontSize: 13 }}>
                ¿Olvidaste tu contraseña?
              </Link>
            </div>

            <Button type="submit" fullWidth loading={enviando} className="acceso-submit">
              Ingresar
            </Button>
          </Stack>
      </form>

      <p className="acceso-footer">
        ¿No tenés cuenta? <Link to="/registro">Registrate gratis</Link>
      </p>
    </AccesoShell>
  );
}
