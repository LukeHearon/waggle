import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import '../../shared/theme.css';
import './teacher.css';
import { App, type Config } from './App.tsx';

const root = createRoot(document.getElementById('root')!);
fetch('config.json').then(r => r.json())
  .then((cfg: Config) => root.render(<App cfg={cfg} />))
  .catch(() => root.render(<p style={{ padding: 24 }}>The page could not read config.json.</p>));
