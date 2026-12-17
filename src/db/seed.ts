import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  collaborationRequests,
  ideas,
  messages,
  profiles,
  projectLinks,
  projectMembers,
  projectMilestones,
  publicationApprovals,
  publications,
} from './schema.ts';
import { computePublicationRevisionHash } from '../lib/domain-validation.ts';

async function upsertSeedProfile(data: {
  authUid: string;
  email: string;
  displayName: string;
  headline: string;
  bio: string;
  skills: string[];
  interests: string[];
  githubUrl: string;
  portfolioUrl: string;
  orcidId: string;
  weeklyHours: number;
}) {
  const existing = await db
    .select()
    .from(profiles)
    .where(eq(profiles.authUid, data.authUid))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  const [inserted] = await db
    .insert(profiles)
    .values({
      ...data,
      role: 'member',
      isSuspended: false,
      onboardingCompleted: true,
    })
    .returning();

  return inserted;
}

export async function runSeed() {
  console.log('Seeding Colloquium dummy profiles and projects...');

  const elena = await upsertSeedProfile({
    authUid: 'seed-elena-rostova',
    email: 'elena.seed@colloquium.invalid',
    displayName: 'Dr. Elena Rostova',
    headline: 'Computational Biologist · Protein Folding & Open Wet-Lab Benchmarks',
    bio: 'Postdoctoral researcher focusing on reproducible structural biology pipelines and low-cost assay automation. Looking for ML systems engineers and bioinformaticians for open benchmarking efforts.',
    skills: ['Python', 'PyTorch', 'Bioinformatics', 'Nextflow', 'JAX'],
    interests: ['Protein Design', 'Open Science', 'Reproducible Benchmarks'],
    githubUrl: 'https://github.com/erostova-lab',
    portfolioUrl: 'https://erostova-lab.github.io',
    orcidId: '0000-0002-1825-0097',
    weeklyHours: 12,
  });

  const marcus = await upsertSeedProfile({
    authUid: 'seed-marcus-chen',
    email: 'marcus.seed@colloquium.invalid',
    displayName: 'Marcus Chen',
    headline: 'Distributed Systems Engineer · Rust, DuckDB & Edge Telemetry',
    bio: 'Former infrastructure engineer building open-source geospatial and climate sensor ingestion pipelines. Happy to own backend data pipelines, storage formats, and TypeScript tooling.',
    skills: ['Rust', 'TypeScript', 'PostgreSQL', 'DuckDB', 'Kubernetes'],
    interests: ['Climate Telemetry', 'Local-First Software', 'Open Data'],
    githubUrl: 'https://github.com/mchen-sys',
    portfolioUrl: 'https://marcuschen.dev',
    orcidId: '',
    weeklyHours: 10,
  });

  const priya = await upsertSeedProfile({
    authUid: 'seed-priya-nair',
    email: 'priya.seed@colloquium.invalid',
    displayName: 'Priya Nair',
    headline: 'HCI & Accessibility Researcher · Multilingual Screen-Reader UX',
    bio: 'Designing assistive interaction models for technical charts, mathematical notation, and clinical workflows in low-connectivity regions.',
    skills: ['TypeScript', 'React', 'ARIA', 'User Studies', 'Figma'],
    interests: ['Accessibility', 'Clinical UX', 'Human-AI Interaction'],
    githubUrl: 'https://github.com/priyanair-hci',
    portfolioUrl: 'https://priyanair.org',
    orcidId: '0000-0003-4119-8821',
    weeklyHours: 8,
  });

  const lucas = await upsertSeedProfile({
    authUid: 'seed-lucas-vermeulen',
    email: 'lucas.seed@colloquium.invalid',
    displayName: 'Lucas Vermeulen',
    headline: 'Grid Forecasting & Energy Economics Analyst',
    bio: 'Modeling microgrid storage dispatch and community solar co-op pricing across European distribution networks.',
    skills: ['Python', 'Julia', 'Optimization', 'Time Series', 'PostgreSQL'],
    interests: ['Grid Decarbonization', 'Microgrids', 'Civic Energy'],
    githubUrl: 'https://github.com/lvermeulen-energy',
    portfolioUrl: '',
    orcidId: '0000-0001-9044-552X',
    weeklyHours: 15,
  });

  const amara = await upsertSeedProfile({
    authUid: 'seed-amara-okafor',
    email: 'amara.seed@colloquium.invalid',
    displayName: 'Amara Okafor',
    headline: 'Applied ML Engineer · Evaluation Harnesses & Edge Quantization',
    bio: 'Specializing in 4-bit quantization, clinical NLP evaluation, and lightweight inference runtimes for community health clinics.',
    skills: ['PyTorch', 'ONNX', 'Python', 'FastAPI', 'Evaluation'],
    interests: ['Edge AI', 'Global Health', 'Model Interpretability'],
    githubUrl: 'https://github.com/amara-ml',
    portfolioUrl: 'https://amaraokafor.ai',
    orcidId: '',
    weeklyHours: 10,
  });

  const existingIdeas = await db.select({ id: ideas.id, title: ideas.title }).from(ideas);
  const existingTitles = new Set(existingIdeas.map((i) => i.title));

  // Project 1: Private details enabled, currently open
  if (!existingTitles.has('Open-Weights Triage Benchmark for Community Clinics')) {
    const [idea1] = await db
      .insert(ideas)
      .values({
        ownerId: amara.id,
        title: 'Open-Weights Triage Benchmark for Community Clinics',
        summary:
          'Building an open, clinician-reviewed benchmark for offline-capable triage assistants operating on 4GB RAM tablets in multilingual rural clinics.',
        privateDetails:
          'Dataset sourcing protocol: 1,200 de-identified vignette cases vetted with two partner clinics in Enugu and Nairobi, evaluated against quantized Llama/Gemma variants using deterministic rubric scoring.',
        isDetailsPrivate: true,
        field: 'Biotech & Health',
        goal: 'Release a reproducible evaluation harness, quantized baseline weights, and a peer-reviewed methods paper.',
        rolesNeeded: ['Clinical UX Researcher', 'Python Evaluation Engineer'],
        skillsNeeded: ['PyTorch', 'Python', 'ARIA', 'Evaluation'],
        commitment: '5-10 hrs/wk',
        compensationType: 'stipend',
        compensationDetails: 'Micro-grant stipend available upon acceptance',
        status: 'in_progress',
      })
      .returning();

    await db.insert(projectMembers).values([
      {
        ideaId: idea1.id,
        userId: amara.id,
        memberRole: 'owner',
        roleLabel: 'Project Lead',
      },
      {
        ideaId: idea1.id,
        userId: priya.id,
        memberRole: 'collaborator',
        roleLabel: 'Clinical UX Researcher',
      },
    ]);

    await db.insert(collaborationRequests).values([
      {
        ideaId: idea1.id,
        requesterId: priya.id,
        roleApplied: 'Clinical UX Researcher',
        note: 'I have run accessibility and multilingual triage studies for mobile health workers and would love to co-design the evaluation rubric.',
        status: 'accepted',
        decidedBy: amara.id,
        decidedAt: new Date(),
      },
      {
        ideaId: idea1.id,
        requesterId: marcus.id,
        roleApplied: 'Offline Packaging Engineer',
        note: 'Interested in helping package the quantized runner and SQLite telemetry store for low-memory tablets.',
        status: 'pending',
      },
    ]);

    await db.insert(projectMilestones).values([
      {
        ideaId: idea1.id,
        title: 'Finalize de-identified vignette schema',
        status: 'done',
        dueDate: '2026-12-20',
        createdBy: amara.id,
      },
      {
        ideaId: idea1.id,
        title: 'Audit multilingual screen-reader output format',
        status: 'in_progress',
        dueDate: '2027-01-08',
        createdBy: priya.id,
      },
    ]);

    await db.insert(projectLinks).values([
      {
        ideaId: idea1.id,
        label: 'Benchmark Harness Repo',
        url: 'https://github.com/amara-ml/clinic-triage-bench',
        category: 'repo',
        addedBy: amara.id,
      },
      {
        ideaId: idea1.id,
        label: 'Usability Protocol Notes',
        url: 'https://priyanair.org/protocols/triage-ux',
        category: 'docs',
        addedBy: priya.id,
      },
    ]);

    await db.insert(messages).values([
      {
        ideaId: idea1.id,
        senderId: amara.id,
        body: 'Welcome Priya! Now that private details are unlocked, let us align on the multilingual rubric before locking baseline runs.',
      },
      {
        ideaId: idea1.id,
        senderId: priya.id,
        body: 'Thanks Amara! Reviewed the vignette format—I will add screen-reader latency checks into the milestone tracker.',
      },
    ]);
  }

  // Project 2: Open Climate & Energy project
  if (!existingTitles.has('Open Microgrid Dispatch Simulator for Municipal Co-ops')) {
    const [idea2] = await db
      .insert(ideas)
      .values({
        ownerId: lucas.id,
        title: 'Open Microgrid Dispatch Simulator for Municipal Co-ops',
        summary:
          'Interactive web simulator and Julia/Python solver comparing battery sizing and dynamic tariff sharing across small neighborhood solar co-ops.',
        privateDetails: '',
        isDetailsPrivate: false,
        field: 'Climate & Energy',
        goal: 'Ship an open-source dispatch engine plus browser visual explorer usable by municipal energy planners.',
        rolesNeeded: ['Frontend Engineer', 'Systems Engineer'],
        skillsNeeded: ['TypeScript', 'React', 'Python', 'PostgreSQL'],
        commitment: '10-20 hrs/wk',
        compensationType: 'unpaid',
        compensationDetails: 'Open-source co-authorship & civic impact',
        status: 'open',
      })
      .returning();

    await db.insert(projectMembers).values({
      ideaId: idea2.id,
      userId: lucas.id,
      memberRole: 'owner',
      roleLabel: 'Project Lead',
    });
  }

  // Project 3: Private Biotech project
  if (!existingTitles.has('Zero-Dependency Nextflow QC Profiler for Assay Plates')) {
    const [idea3] = await db
      .insert(ideas)
      .values({
        ownerId: elena.id,
        title: 'Zero-Dependency Nextflow QC Profiler for Assay Plates',
        summary:
          'Lightweight plate-reader anomaly detector that flags edge-well evaporation and pipetting drift before downstream structural analysis.',
        privateDetails:
          'Includes 480 anonymized plate QC matrices from our wet-lab partner plus our Bayesian drift model parameters prior to preprint submission.',
        isDetailsPrivate: true,
        field: 'Open Science & Tools',
        goal: 'Publish an Apache-2.0 CLI tool and benchmark paper.',
        rolesNeeded: ['Rust / CLI Engineer', 'Biostatistician'],
        skillsNeeded: ['Rust', 'Python', 'Bioinformatics', 'Nextflow'],
        commitment: '5-10 hrs/wk',
        compensationType: 'paid',
        compensationDetails: 'Hourly research contractor budget available',
        status: 'open',
      })
      .returning();

    await db.insert(projectMembers).values({
      ideaId: idea3.id,
      userId: elena.id,
      memberRole: 'owner',
      roleLabel: 'Project Lead',
    });
  }

  // Project 4: Systems & Infrastructure project
  if (!existingTitles.has('Columnar Parquet Browser for Edge Hydrological Sensors')) {
    const [idea4] = await db
      .insert(ideas)
      .values({
        ownerId: marcus.id,
        title: 'Columnar Parquet Browser for Edge Hydrological Sensors',
        summary:
          'Zero-backend DuckDB-Wasm explorer for inspecting high-frequency stream gauge Parquet archives directly from municipal object storage.',
        privateDetails: '',
        isDetailsPrivate: false,
        field: 'Systems & Infrastructure',
        goal: 'Release v1.0 web explorer and field deployment guide.',
        rolesNeeded: ['HCI Designer', 'Visualization Engineer'],
        skillsNeeded: ['TypeScript', 'DuckDB', 'React', 'Rust'],
        commitment: '1-5 hrs/wk',
        compensationType: 'unpaid',
        compensationDetails: '',
        status: 'open',
      })
      .returning();

    await db.insert(projectMembers).values({
      ideaId: idea4.id,
      userId: marcus.id,
      memberRole: 'owner',
      roleLabel: 'Project Lead',
    });
  }

  // Project 5: Unanimously Published Project!
  if (!existingTitles.has('Accessible Sonification Grammar for Scientific Plots')) {
    const [idea5] = await db
      .insert(ideas)
      .values({
        ownerId: priya.id,
        title: 'Accessible Sonification Grammar for Scientific Plots',
        summary:
          'Declarative JSON schema and WebAudio synthesizer translating scatter plots, confidence bands, and residual diagnostics into navigable audio cues.',
        privateDetails: '',
        isDetailsPrivate: false,
        field: 'Human-Computer Interaction',
        goal: 'Deliver an open TypeScript library, interactive playground, and ACM ASSETS workshop note.',
        rolesNeeded: ['WebAudio Engineer', 'Data Visualization Specialist'],
        skillsNeeded: ['TypeScript', 'React', 'ARIA', 'User Studies'],
        commitment: '5-10 hrs/wk',
        compensationType: 'unpaid',
        compensationDetails: '',
        status: 'published',
      })
      .returning();

    await db.insert(projectMembers).values([
      {
        ideaId: idea5.id,
        userId: priya.id,
        memberRole: 'owner',
        roleLabel: 'Lead HCI Researcher',
      },
      {
        ideaId: idea5.id,
        userId: marcus.id,
        memberRole: 'collaborator',
        roleLabel: 'TypeScript & WebAudio Systems',
      },
    ]);

    const abstract =
      'Blind and low-vision researchers frequently encounter scientific figures exported as inaccessible raster images. We introduce a declarative sonification grammar that compiles statistical plot specifications into keyboard-navigable WebAudio trajectories and synchronized screen-reader summaries. In a 14-participant evaluation, researchers identified correlation direction and outlier clusters 2.4x faster than with tabular alt-text alone.';
    const repoUrl = 'https://github.com/priyanair-hci/sonify-grammar';
    const demoUrl = 'https://priyanair.org/sonify-demo';
    const paperUrl = 'https://arxiv.org/abs/2601.04219';
    const revisionHash = computePublicationRevisionHash({
      abstract,
      repoUrl,
      demoUrl,
      paperUrl,
    });
    const publishedAt = new Date();

    const [pub] = await db
      .insert(publications)
      .values({
        ideaId: idea5.id,
        abstract,
        repoUrl,
        demoUrl,
        paperUrl,
        status: 'published',
        revisionHash,
        publishedAt,
      })
      .returning();

    await db.insert(publicationApprovals).values([
      {
        publicationId: pub.id,
        userId: priya.id,
        approved: true,
        revisionHash,
        approvedAt: publishedAt,
      },
      {
        publicationId: pub.id,
        userId: marcus.id,
        approved: true,
        revisionHash,
        approvedAt: publishedAt,
      },
    ]);
  }

  console.log('Seed completed cleanly.');
}

const isDirectRun =
  process.argv[1] && process.argv[1].endsWith('seed.ts');

if (isDirectRun) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
