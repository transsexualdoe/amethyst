import { useMemo, useState } from 'react';
import createQr from 'qrcode-generator';
import type { PhoneReport } from '@shared/phone';
import { useApp, useSettings } from '@/app/stores';
import { Button, Switch } from '@/components/ui/buttons';
import { Row, Section } from './section';

export function PhoneSection() {
  const { report } = useApp();
  const enabled = useSettings((state) => state.settings.phone.enabled);
  const phone = useSettings((state) => state.phone);
  const update = useSettings((state) => state.update);
  return (
    <Section title="Phone access">
      <Row
        title="Listen on your phone"
        control={
          <Switch
            label="Phone access"
            isOn={enabled}
            onChange={(enabled) => void update({ phone: { enabled } }).catch(report)}
          />
        }
      >
        Play the music files on this PC from your phone, on the same Wi-Fi. Others on that Wi-Fi could listen in, so only
        turn this on at home or on a network you trust.
      </Row>
      {enabled && phone.state === 'failed' && <p role="alert" className="px-4 py-3 text-danger">{phone.reason}</p>}
      {enabled && phone.state === 'on' && <Pairing phone={phone} />}
    </Section>
  );
}

function Pairing({ phone }: { phone: Extract<PhoneReport, { state: 'on' }> }) {
  const { report } = useApp();
  const remove = useSettings((state) => state.removePhone);
  const renew = useSettings((state) => state.newPhoneCode);
  const { code, phones, otherAddresses } = phone;
  const [selected, select] = useState('');
  const address = otherAddresses.includes(selected) ? selected : phone.address;
  const image = useMemo(() => {
    if (!address) return;
    const qr = createQr(0, 'M');
    // The browser keeps the fragment out of request URLs.
    qr.addData(address + '/#' + code);
    qr.make();
    return qr.createDataURL(4);
  }, [address, code]);
  return (
    <>
      {address ? (
        <div className="flex items-center gap-5 px-4 py-4">
          <img alt="Scan to pair your phone" className="shrink-0 rounded-lg" src={image} />
          <div className="min-w-0 text-sm text-dim">
            Scan this with your phone’s camera, or open{' '}
            <code aria-label="Phone address" className="select-text text-ink">{address}</code> and enter
            <div className="my-2 flex items-center gap-3">
              <code aria-label="Pairing code" className="select-text text-xl font-semibold tracking-widest text-accent-ink">
                {code}
              </code>
              <Button onClick={() => void renew().catch(report)}>New Code</Button>
            </div>
            Each code works once for five minutes.
            {phone.address && otherAddresses.length > 0 && (
              <label className="mt-3 block">
                Can’t connect? Try another address.
                <select
                  aria-label="Network address"
                  className="mt-1 block rounded-md border border-line bg-raised px-2 py-1 text-ink"
                  value={address}
                  onChange={(event) => select(event.target.value)}
                >
                  {[phone.address, ...otherAddresses].map((url) => <option key={url}>{url}</option>)}
                </select>
              </label>
            )}
          </div>
        </div>
      ) : (
        <Row title="This PC is not connected to a network." />
      )}
      {phones.map(({ id, name, pairedAt, lastSeenAt }) => (
        <Row key={id} title={name} control={<Button onClick={() => void remove(id).catch(report)}>Remove</Button>}>
          Paired {new Date(pairedAt).toLocaleString()} · Last seen {new Date(lastSeenAt).toLocaleString()}
        </Row>
      ))}
      <p className="px-4 py-3 text-sm text-dim">
        Closing the window keeps Amethyst in the tray. Choose Quit there to stop sharing.
      </p>
    </>
  );
}
