import { useState } from 'react';
import type { AppApi } from '../App';
import { MapView } from './MapView';
import { ModeSwitch, saveMode, savedMode, type Mode } from './ModeSwitch';
import { VoyageView } from './VoyageView';

/** Carte des naissances, ou voyage de la famille au fil des années. */
export function MapPage({ api, padRight }: { api: AppApi; padRight: boolean }) {
  const [mode, setMode] = useState<Mode<'carte'>>(() => savedMode('carte'));
  const View = mode === 'voyage' ? VoyageView : MapView;
  return <View api={api} padRight={padRight} modes={<ModeSwitch page="carte" mode={mode} onMode={m => { saveMode(m, 'carte'); setMode(m); }} />} />;
}
