import Image from "next/image";
export function Brand() {
  return (
    <Image
      src="/alohris.png"
      width={156}
      height={49}
      priority
      unoptimized
      className="brand"
      alt="AloHris"
    />
  );
}
