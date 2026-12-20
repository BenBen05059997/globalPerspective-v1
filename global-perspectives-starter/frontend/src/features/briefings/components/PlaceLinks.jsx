import { Fragment } from 'react';
import EntityLink from '@/shared/ui/EntityLink.jsx';

export default function PlaceLinks({ names, className, sep = null }) {
  return (names || []).map((name, i) => (
    <Fragment key={name}>
      {sep && i > 0 ? sep : null}
      <EntityLink kind="country" id={name} className={className}>{name}</EntityLink>
    </Fragment>
  ));
}
