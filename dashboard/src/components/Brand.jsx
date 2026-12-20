import { Link } from 'react-router-dom';

export default function Brand() {
  return <Link className="brand" to="/" aria-label="ExperimentHub home">
    <img src="/crest.svg" alt="" width="40" height="40" />
    ExperimentHub
  </Link>;
}
