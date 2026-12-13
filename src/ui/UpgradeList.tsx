/**
 * Settings → Picture & sound: what is connected can do and Skrin is not set
 * to use, in full. Home says it in one line (qualityNotice.ts) and leads here.
 */
import { useEffect, useState } from 'react';
import { POLICY_EVENT } from '../player/devicePolicy';
import { readUpgrades, type Upgrade } from './qualityNotice';

export default function UpgradeList() {
  const [upgrades, setUpgrades] = useState<Upgrade[]>([]);
  useEffect(() => {
    let live = true;
    const read = () =>
      void readUpgrades()
        .then((found) => live && setUpgrades(found))
        .catch((e) => console.warn('settings: upgrades not read', e));
    read();
    window.addEventListener(POLICY_EVENT, read);
    return () => {
      live = false;
      window.removeEventListener(POLICY_EVENT, read);
    };
  }, []);

  if (upgrades.length === 0) return null;
  return (
    <ul className="settings-upgrades">
      {upgrades.map((u) => (
        <li key={u.id}>{u.text}</li>
      ))}
    </ul>
  );
}
