import { useEffect, useState } from 'react';
import { useToast } from '../../lib/toast';
import { CreateTicketFormCard } from './CreateTicketFormCard';
import { EmailOtpCard } from './EmailOtpCard';
import { GuestFlowLayout } from './GuestFlowLayout';
import { GuestTicket, requestGuestOtp, verifyGuestOtp } from './guestApi';
import { clearGuestSession, loadGuestSession, saveGuestSession } from './guestSession';
import { MyTicketsPanel } from './MyTicketsPanel';

type Phase = 'auth' | 'form' | 'list';

export function CreateTicketPage() {
  const { push } = useToast();
  const [phase, setPhase] = useState<Phase>('auth');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [guestToken, setGuestToken] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const session = loadGuestSession();
    if (session) {
      setEmail(session.email);
      setGuestToken(session.guestToken);
      setPhase('form');
    }
  }, []);

  async function sendOtp() {
    setBusy(true);
    try {
      const res = await requestGuestOtp(email, 'CREATE_TICKET');
      setDevOtp(res.devOtp || null);
      setOtp('');
      setOtpSent(true);
      push(res.delivered ? 'OTP sent to your email' : 'OTP ready (check tip below)');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setBusy(false);
    }
  }

  async function confirmOtp() {
    setBusy(true);
    try {
      const res = await verifyGuestOtp(email, 'CREATE_TICKET', otp);
      setGuestToken(res.guestToken);
      saveGuestSession({
        email: res.email,
        guestToken: res.guestToken,
        purpose: 'CREATE_TICKET',
      });
      setPhase('form');
      push('Email verified');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setBusy(false);
    }
  }

  function onCreated(ticket: GuestTicket) {
    push(`Ticket ${ticket.ticketNumber} created`);
    setPhase('list');
  }

  if (phase === 'auth') {
    return (
      <GuestFlowLayout
        activeNav="create"
        title="Create Your Support Ticket"
        description="Report an issue or request support using your email and OTP."
      >
        <EmailOtpCard
          mode="create"
          email={email}
          onEmailChange={setEmail}
          otp={otp}
          onOtpChange={setOtp}
          otpSent={otpSent}
          busy={busy}
          devOtp={devOtp}
          onSendOtp={sendOtp}
          onVerify={confirmOtp}
          onChangeEmail={() => {
            setOtpSent(false);
            setOtp('');
            setDevOtp(null);
          }}
        />
      </GuestFlowLayout>
    );
  }

  if (phase === 'form') {
    return (
      <GuestFlowLayout
        activeNav="create"
        title="Create Your Support Ticket"
        description="Fill in the ticket details. Your email is already verified."
      >
        <CreateTicketFormCard
          email={email}
          guestToken={guestToken}
          onCreated={onCreated}
          onCancel={() => setPhase('list')}
        />
      </GuestFlowLayout>
    );
  }

  return (
    <GuestFlowLayout
      activeNav="track"
      title="My Ticket"
      description="View, track and get updates on tickets raised with your verified email."
    >
      <MyTicketsPanel
        email={email}
        guestToken={guestToken}
        onCreateNew={() => setPhase('form')}
        onSessionExpired={() => {
          clearGuestSession();
          setGuestToken('');
          setOtpSent(false);
          setOtp('');
          setPhase('auth');
          push('Session expired. Please verify OTP again.');
        }}
      />
    </GuestFlowLayout>
  );
}
