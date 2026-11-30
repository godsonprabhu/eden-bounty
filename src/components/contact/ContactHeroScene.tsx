"use client";

import Image from "next/image";
import { ContactCard } from "@/components/contact/ContactCard";
import { ContactForm } from "@/components/contact/ContactForm";

export function ContactHeroScene() {
  return (
    <section
      className="relative min-h-screen w-full bg-paper text-ink pt-28 pb-20 sm:pt-32 sm:pb-28"
      aria-label="Corporate Contact and Operations Desk"
    >
      <h1 className="sr-only">Contact Eden Bounty</h1>
      {/* =========================================================================
          BACKGROUND LAYER: Cinematic Port & Maritime Terminal
          ========================================================================= */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0">
          <Image
            src="/images/contact/port-cargo-ship-bg.jpg"
            alt="International Commercial Seaport with Container Cargo Ship and Gantry Cranes"
            fill
            priority
            quality={90}
            sizes="100vw"
            className="object-cover object-center filter brightness-[0.78] contrast-[1.12]"
          />
        </div>

        {/* Corporate Color Grading Overlays */}
        <div className="absolute inset-0 bg-gradient-to-r from-paper/95 via-paper/85 to-paper/90 lg:from-paper/92 lg:via-paper/75 lg:to-paper/92 backdrop-blur-[1.5px]" />
        <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-paper via-paper/80 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-paper via-paper/90 to-transparent" />
        <div className="absolute bottom-1/4 left-1/4 w-96 h-96 rounded-full bg-brand/10 blur-3xl pointer-events-none" />
      </div>

      {/* =========================================================================
          FOREGROUND COMPOSITION:
          Left: Official Corporate Identification & Contact Card
          Right: Modern Commercial Contact Form
          ========================================================================= */}
      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left Column: Official Corporate Registry Card */}
          <div className="lg:col-span-5 order-2 lg:order-1 flex flex-col justify-start">
            <ContactCard />
          </div>

          {/* Right Column: Modern Corporate Contact Form */}
          <div className="lg:col-span-7 order-1 lg:order-2 flex flex-col justify-start">
            <ContactForm />
          </div>
        </div>
      </div>
    </section>
  );
}
