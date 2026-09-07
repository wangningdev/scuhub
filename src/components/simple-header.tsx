import { Header } from "./workspace-ui";
export function SimpleHeader({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <>
      <Header />
      <div className="workspace page-heading">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
    </>
  );
}
