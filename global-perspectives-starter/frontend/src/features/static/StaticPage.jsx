import Card from '@/shared/ui/Card.jsx';
import '@/features/static/StaticPage.css';

export default function StaticPage({ title, lede = null, width = 'lg', children }) {
  return (
    <Card as="article" className={`sp-wrap sp-wrap--${width}`}>
      <h1 className="sp-title">{title}</h1>
      {lede ? <p className="sp-lede">{lede}</p> : null}
      {children}
    </Card>
  );
}

export function StaticSection({ title, children }) {
  return (
    <section className="sp-block">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
