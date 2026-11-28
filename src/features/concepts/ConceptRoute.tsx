import { useEffect } from 'react';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/cyrillic-800.css';
import './concepts.css';
import { ConceptIcon } from './ConceptIcon';
import { CardHome, RoomHome, WorldHome } from './ConceptHomes';
import { ConceptPanel, GameDock } from './ConceptWidgets';
import { concepts, type ConceptId } from './conceptFixtures';
import { useConceptPlay } from './useConceptPlay';

const homes = { a: RoomHome, b: CardHome, c: WorldHome };

function ReviewBar() {
  return <header className="cx-review">
    <span className="cx-review-label">Дизайн-концепт · данные и события вымышлены</span>
    <nav aria-label="Сравнение концептов">
      <NavLink end to="/concepts">Сравнить</NavLink>
      {concepts.map((concept) => <NavLink key={concept.id} end to={`/concepts/${concept.id}`} aria-label={`Концепт ${concept.id.toUpperCase()}. ${concept.name}`}>{concept.id.toUpperCase()}</NavLink>)}
    </nav>
  </header>;
}

function Gallery() {
  return <div className="concept-root concept-gallery" lang="ru">
    <ReviewBar />
    <main id="main-content" tabIndex={-1} className="cx-gallery">
      <div className="cx-gallery-heading"><ConceptIcon name="leaf" /><h1>Главный экран BLOOMVERSE</h1></div>
      <ul className="cx-gallery-grid">{concepts.map((concept) =>
        <li key={concept.id} className={`cx-gallery-card gallery-${concept.id}`}>
          <Link to={`/concepts/${concept.id}`}><div className="cx-gallery-art"><span>{concept.id.toUpperCase()}</span><img src={`/concept-art/${concept.image}`} alt="" /></div><div className="cx-gallery-caption"><h2>{concept.name}</h2><p>{concept.kind}</p><strong>Открыть концепт</strong></div></Link>
        </li>,
      )}</ul>
    </main>
  </div>;
}

function Concept({ variant }: { variant: ConceptId }) {
  const play = useConceptPlay(variant);
  const Home = homes[variant];
  useEffect(() => {
    document.getElementById('main-content')?.focus({ preventScroll: true });
  }, [variant]);

  return <div className={`concept-root concept-${variant}`} lang="ru">
    <ReviewBar />
    <main id="main-content" tabIndex={-1} className="cx-game"><Home play={play} /><GameDock play={play} /></main>
    {play.panel && <ConceptPanel key={play.panel} panel={play.panel} play={play} />}
  </div>;
}

export default function ConceptRoute() {
  return <Routes>
    <Route index element={<Gallery />} />
    <Route path="a" element={<Concept key="a" variant="a" />} />
    <Route path="b" element={<Concept key="b" variant="b" />} />
    <Route path="c" element={<Concept key="c" variant="c" />} />
    <Route path="*" element={<Navigate to="/concepts" replace />} />
  </Routes>;
}
