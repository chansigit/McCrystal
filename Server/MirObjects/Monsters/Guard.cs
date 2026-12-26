using System.Drawing;
﻿using Server.MirDatabase;
using S = ServerPackets;

namespace Server.MirObjects.Monsters
{
    public class Guard : MonsterObject
    {
        public override bool Blocking
        {
            get { return !Dead; }
        }

        protected override bool CanMove
        {
            get { return (Route.Count > 0 || Master != null) && !Dead && Envir.Time > MoveTime && Envir.Time > ActionTime && Envir.Time > ShockTime; }
        }

        protected override bool CanRegen
        {
            get { return Fights && base.CanRegen; }
        }

        /// <summary>One that is somebody's pet stays out of reach.</summary>
        private bool Fights => Settings.GuardsFightBack && Master == null;

        /// <summary>How long it is after somebody who struck it, as in 1.76.</summary>
        private const long Grudge = 30000;
        private MapObject foe;
        private long foeUntil;

        /// <summary>Whether this player struck it a short while ago.</summary>
        internal bool Remembers(MapObject player) => player == foe && Envir.Time < foeUntil;

        private void Provoke(MapObject by)
        {
            foe = by;
            foeUntil = Envir.Time + Grudge;
        }

        protected internal Guard(MonsterInfo info)
            : base(info)
        {
            NameColour = Color.SkyBlue;
        }

        public override void Spawned()
        {
            if (Respawn != null && Respawn.Info.Direction < 8)
                Direction = (MirDirection)Respawn.Info.Direction;
            
            base.Spawned();
        }



        protected override bool InAttackRange()
        {
            if (Target.CurrentMap != CurrentMap) return false;

            return Target.CurrentLocation != CurrentLocation && Functions.InRange(CurrentLocation, Target.CurrentLocation, Info.ViewRange);
        }

        protected override void ProcessRegen()
        {
            if (Fights) base.ProcessRegen();
        }
        protected override void ProcessRoam()
        {
            if (CanMove)
                base.ProcessRoam();
        }

        public override bool IsAttackTarget(HumanObject attacker) => Fights && base.IsAttackTarget(attacker);
        // Of monsters only pets, which turn on a guard that is after them or their master.
        public override bool IsAttackTarget(MonsterObject attacker) => Fights && attacker?.Master != null && base.IsAttackTarget(attacker);
        public override int Attacked(HumanObject attacker, int damage, DefenceType type = DefenceType.ACAgility, bool damageWeapon = true)
        {
            if (!Fights) return 0;
            Provoke(attacker);
            return base.Attacked(attacker, damage, type, damageWeapon);
        }
        public override int Attacked(MonsterObject attacker, int damage, DefenceType type = DefenceType.ACAgility) =>
            Fights ? base.Attacked(attacker, damage, type) : 0;
        public override void ApplyPoison(Poison p, MapObject Caster = null, bool NoResist = false, bool ignoreDefence = true)
        {
            if (Fights && p.Owner is HumanObject) Provoke(p.Owner);
            base.ApplyPoison(p, Caster, NoResist, ignoreDefence);
        }
        public override int Struck(int damage, DefenceType type = DefenceType.ACAgility)
        {
            return Fights ? base.Struck(damage, type) : 0;
        }
        public override void Die()
        {
            if (Fights) base.Die();
        }

        protected override void Attack()
        {
            if (!Target.IsAttackTarget(this)) return;

            Point target = Target.Back;
            MirDirection dir = Functions.DirectionFromPoint(target, Target.CurrentLocation);

            Broadcast(new S.ObjectAttack { ObjectID = ObjectID, Direction = dir, Location = target });
            Broadcast(new S.ObjectTurn { ObjectID = ObjectID, Direction = Direction, Location = CurrentLocation });

            ActionTime = Envir.Time + 500;
            AttackTime = Envir.Time + AttackSpeed;

            int damage = GetAttackPower(Stats[Stat.MinDC], Stats[Stat.MaxDC]);

            if (Target.Race != ObjectType.Player && !(Settings.GuardsStrikePets && Target.Master != null)) damage = int.MaxValue;

            if (damage == 0) return;

            DelayedAction action = new DelayedAction(DelayedType.Damage, Envir.Time + 300, Target, damage, DefenceType.AC);
            ActionList.Add(action);
        }
    }
}
