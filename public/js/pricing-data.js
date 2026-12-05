/**
 * Bicutan Auto Exchange — Official Service & Price List Data
 * Directly synced with the official Carwash & Detailing Price Lists.
 */
window.BAE_PRICING = {
  vehicleSizes: [
    {
      id: "small",
      code: "S",
      name: "Small Hatchback",
      shortName: "Small",
      examples: "Wigo, Brio, Mirage, Swift, Picanto",
      detailingTier: "small",
      backToZero: 500,
      express: {
        carWash: 150,
        handWax: 400,
        headlightRestoration: 1000,
        asphaltRemoval: 500,
        armorAll: 200,
        glassAcidRainRemoval: 700,
        engineWash: 700,
        waxDualAction: 1800
      },
      labor: {
        handwaxLabor: 130,
        seatCoverRemoval: 100,
        seatCoverInstall: 150
      }
    },
    {
      id: "medium",
      code: "M",
      name: "Medium Subcompact Sedan",
      shortName: "Medium",
      examples: "Vios, City, Mirage G4, Almera, Accent",
      detailingTier: "medium",
      backToZero: 800,
      express: {
        carWash: 180,
        handWax: 500,
        headlightRestoration: 1000,
        asphaltRemoval: 700,
        armorAll: 300,
        glassAcidRainRemoval: 800,
        engineWash: 700,
        waxDualAction: 2000
      },
      labor: {
        handwaxLabor: 150,
        seatCoverRemoval: 150,
        seatCoverInstall: 200
      }
    },
    {
      id: "largeA",
      code: "L-A",
      name: "Large - A Subcompact SUV",
      shortName: "Large-A",
      examples: "Raize, HR-V, Stonic, Coolray, Territory",
      detailingTier: "large",
      backToZero: 800,
      express: {
        carWash: 200,
        handWax: 500,
        headlightRestoration: 1000,
        asphaltRemoval: 800,
        armorAll: 300,
        glassAcidRainRemoval: 900,
        engineWash: 700,
        waxDualAction: 2000
      },
      labor: {
        handwaxLabor: 180,
        seatCoverRemoval: 200,
        seatCoverInstall: 300
      }
    },
    {
      id: "largeB",
      code: "L-B",
      name: "Large - B Compact SUV",
      shortName: "Large-B",
      examples: "CR-V, RAV4, Xpander, Rush, Tucson, Innova",
      detailingTier: "large",
      backToZero: 800,
      express: {
        carWash: 220,
        handWax: 600,
        headlightRestoration: 1000,
        asphaltRemoval: 800,
        armorAll: 300,
        glassAcidRainRemoval: 1000,
        engineWash: 800,
        waxDualAction: 2500
      },
      labor: {
        handwaxLabor: 180,
        seatCoverRemoval: 200,
        seatCoverInstall: 300
      }
    },
    {
      id: "xlarge",
      code: "XL",
      name: "X Large Midsize SUV",
      shortName: "X Large",
      examples: "Fortuner, Montero Sport, Everest, Terra, MU-X",
      detailingTier: "large",
      backToZero: 800,
      express: {
        carWash: 250,
        handWax: 700,
        headlightRestoration: 1000,
        asphaltRemoval: 800,
        armorAll: 300,
        glassAcidRainRemoval: 1000,
        engineWash: 800,
        waxDualAction: 2800
      },
      labor: {
        handwaxLabor: 200,
        seatCoverRemoval: 250,
        seatCoverInstall: 300
      }
    },
    {
      id: "xxlarge",
      code: "2XL",
      name: "2X Large Fullsized SUV / Pickup",
      shortName: "2X Large",
      examples: "Hilux, Ranger, Navara, Strada, Land Cruiser",
      detailingTier: "large",
      backToZero: 800,
      express: {
        carWash: 300,
        handWax: 800,
        headlightRestoration: 1000,
        asphaltRemoval: 800,
        armorAll: 400,
        glassAcidRainRemoval: 1000,
        engineWash: 1000,
        waxDualAction: 3000
      },
      labor: {
        handwaxLabor: 220,
        seatCoverRemoval: 200,
        seatCoverInstall: 350
      }
    },
    {
      id: "van",
      code: "VAN",
      name: "Vans (10 Seaters Above)",
      shortName: "Vans (10+)",
      examples: "HiAce, Urvan, Grandia, Staria, Super Grandia",
      detailingTier: "large",
      backToZero: 1200,
      express: {
        carWash: 400,
        handWax: 1200,
        headlightRestoration: 1000,
        asphaltRemoval: 1000,
        armorAll: 500,
        glassAcidRainRemoval: 1500,
        engineWash: 1000,
        waxDualAction: 4000
      },
      labor: {
        handwaxLabor: 250,
        seatCoverRemoval: 400,
        seatCoverInstall: 500
      }
    }
  ],

  expressServices: [
    {
      key: "carWash",
      name: "Car Wash",
      badge: "Essential",
      duration: "30–45 mins",
      description: "Thorough exterior foam wash, underbody rinse, vacuum, tire black, and streak-free wipe down."
    },
    {
      key: "handWax",
      name: "Hand Wax",
      badge: "Free Wash",
      duration: "60–75 mins",
      description: "Hand-applied gloss wax protection for deep shine and UV defense. Includes a FREE Car Wash."
    },
    {
      key: "headlightRestoration",
      name: "Headlight Restoration",
      badge: "Clarity",
      duration: "45–60 mins",
      description: "Removes yellowing, hazing, and oxidation from lenses to restore crystal-clear nighttime visibility."
    },
    {
      key: "asphaltRemoval",
      name: "Asphalt Removal",
      badge: "Decontam",
      duration: "45 mins",
      description: "Safe, paint-friendly removal of stubborn road tar, asphalt spots, and lower-panel grime."
    },
    {
      key: "armorAll",
      name: "Armor All Treatment",
      badge: "Interior Shine",
      duration: "25 mins",
      description: "Conditions and protects dashboard, door trims, and vinyl surfaces against cracking and fading."
    },
    {
      key: "glassAcidRainRemoval",
      name: "Glass Acid Rain Removal",
      badge: "Watermarks",
      duration: "45–60 mins",
      description: "Deep glass polishing to eliminate stubborn watermarks and acid rain stains on windshield and windows."
    },
    {
      key: "engineWash",
      name: "Engine Wash w/ Degreaser",
      badge: "Bay Care",
      duration: "45 mins",
      description: "Careful engine bay degreasing, rinsing, drying, and protective dressing for a crisp, clean bay."
    },
    {
      key: "waxDualAction",
      name: "Wax Dual Action Polisher",
      badge: "Machine Gloss",
      duration: "2–3 hrs",
      description: "Machine-applied dual-action wax buffing that minimizes light swirls and brings out mirror-like gloss."
    }
  ],

  detailingPackages: [
    {
      id: "full-detailing",
      name: "Full Detailing Package",
      featured: true,
      badge: "Best Value • All-In",
      subtitle: "Interior, Exterior, Engine Detailing, Bac to Zero, w/ Ceramic Coating & Carwash",
      duration: "1–2 Days",
      inclusions: [
        "Complete Interior Deep Detailing",
        "Complete Exterior Paint Detailing",
        "Engine Bay Detailing & Dressing",
        "Bac to Zero Cabin Sanitation",
        "Ceramic Coating Protection",
        "Complimentary Premium Carwash"
      ],
      prices: {
        small: 7999,
        medium: 10999,
        large: 13999
      }
    },
    {
      id: "exterior-detailing",
      name: "Exterior Detailing",
      featured: false,
      badge: "Free Carwash & Ceramic Coating",
      subtitle: "Free Carwash and Ceramic Coating",
      duration: "6–8 Hours",
      inclusions: [
        "Multi-stage Paint Decontamination",
        "Machine Gloss Enhancement & Polishing",
        "Hydrophobic Ceramic Coating Application",
        "Trim, Chrome & Wheel Restoration",
        "Complimentary Premium Carwash"
      ],
      prices: {
        small: 4999,
        medium: 6999,
        large: 8999
      }
    },
    {
      id: "interior-detailing",
      name: "Interior Detailing",
      featured: false,
      badge: "Free Bac to Zero",
      subtitle: "Free Bac to Zero",
      duration: "4–6 Hours",
      inclusions: [
        "Deep Vacuum & Crevice Extraction",
        "Seats, Sidings, Ceiling & Dashboard Scrub",
        "Leather / Vinyl Conditioning & Protection",
        "Odor & Stain Elimination",
        "FREE Bac to Zero Antibacterial Mist"
      ],
      prices: {
        small: 3500,
        medium: 4500,
        large: 5500
      }
    },
    {
      id: "carpet-pulldown",
      name: "Carpet Pull-Down",
      featured: false,
      badge: "Deep Flood / Odor Fix",
      subtitle: "Complete seat & carpet removal for deep wash and under-floor drying",
      duration: "1–2 Days",
      inclusions: [
        "Full Seat & Floor Carpet Removal",
        "Heavy-Duty Shampoo Extraction & Rinse",
        "Under-Floor Pan Cleaning & Disinfection",
        "Complete Moisture Drying to Prevent Mildew",
        "Precision Re-installation of Carpet & Seats"
      ],
      prices: {
        small: 4300,
        medium: 6600,
        large: 8550
      }
    }
  ],

  perPanelAddons: [
    {
      id: "paint-correction",
      name: "Paint Correction",
      unit: "per panel",
      price: 500,
      description: "Targeted multi-step compound and polish to remove swirls, light scratches, and dullness per panel."
    },
    {
      id: "panel-buffing",
      name: "Panel Buffing",
      unit: "per panel",
      price: 500,
      description: "High-gloss rotary/DA buffing to restore clarity and uniform shine on individual body panels."
    }
  ],

  motorcycleRates: [
    {
      id: "moto-under-350-wash",
      category: "350cc Below",
      label: "Motorcycle Wash (350cc Below)",
      examples: "Click, NMAX, PCX, Mio, Raider, ADV 160",
      washPrice: 80,
      withWaxPrice: 130
    },
    {
      id: "moto-400-above-wash",
      category: "400cc Above",
      label: "Big Bike Wash (400cc Above)",
      examples: "Ninja 400, Dominar 400, Z900, Rebel 500, Versys 1000, Speed 400",
      washPrice: 100,
      withWaxPrice: 150
    }
  ],

  laborServices: [
    {
      id: "armor-all-labor",
      name: "Armor All Labor",
      flatPrice: 50,
      description: "Application labor charge if customer provides their own Armor All product."
    },
    {
      id: "handwax-labor",
      key: "handwaxLabor",
      name: "Handwax Labor",
      description: "Expert hand-waxing labor using customer-supplied wax."
    },
    {
      id: "seat-cover-removal",
      key: "seatCoverRemoval",
      name: "Seat Cover Removal Labor",
      description: "Careful removal of fitted seat covers without damaging clips or upholstery."
    },
    {
      id: "seat-cover-install",
      key: "seatCoverInstall",
      name: "Seat Cover Install Labor",
      description: "Snug, wrinkle-free installation of new or freshly washed seat covers."
    }
  ]
};
